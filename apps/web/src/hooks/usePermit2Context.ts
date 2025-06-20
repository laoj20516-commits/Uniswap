import { Address } from '../types/permit2';
import { bigintReplacer, bigintReviver } from '../utils/serialization';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getAddress, Hash, isAddress } from 'viem';
import { useAccount, useChainId, usePublicClient, useWalletClient } from 'wagmi';

// 类型定义
interface NonceData {
  timestamp: number;
  nonces: [Hash, string][];
}

interface NonceUpdateEvent {
  key: Hash | 'all';
  nonce: string;
  chainId: number;
}

interface Permit2Context {
  address: Address | null;
  chainId: number;
  isConnected: boolean;
  walletClient: ReturnType<typeof useWalletClient>['data'];
  publicClient: ReturnType<typeof usePublicClient>;
  nonces: Map<Hash, bigint>;
  updateNonce: (token: Address, spender: Address, nonce: bigint) => void;
  getCachedNonce: (token: Address, spender: Address) => bigint | null;
  assertReady: () => {
    address: Address;
    walletClient: NonNullable<ReturnType<typeof useWalletClient>['data']>;
    publicClient: NonNullable<ReturnType<typeof usePublicClient>>;
  };
}

// 常量定义
const LOCAL_STORAGE_KEY = 'permit2-nonces-v2';
const NONCE_UPDATE_EVENT = 'permit2-nonce-update-v2';
const MAX_NONCE_AGE_MS = 7 * 24 * 3600 * 1000; // 7天缓存有效期
const STORAGE_DEBOUNCE_MS = 300; // 持久化防抖时间
const STORAGE_EVENT_THROTTLE_MS = 200; // 存储事件节流时间
const DEFAULT_NONCE = 0n; // 默认nonce值

/**
 * 将字符串值转换为BigInt
 * @param value 要转换的值
 * @returns BigInt值
 */
const stringToBigInt = (value: string | bigint): bigint => {
  return typeof value === 'string' ? BigInt(value) : value;
};

/**
 * 将NonceData转换为Map<Hash, bigint>
 * @param data NonceData对象
 * @returns 转换后的Map
 */
const nonceDataToMap = (data: NonceData): Map<Hash, bigint> => {
  const entries = data.nonces.map(
    ([key, value]) => [key, stringToBigInt(value)] as [Hash, bigint]
  );
  return new Map(entries);
};

/**
 * 生成标准化的存储键
 * @param token 代币地址
 * @param spender 授权地址
 * @returns 标准化的存储键
 */
const getNonceKey = (token: Address, spender: Address): Hash => {
  // 统一规范化地址
  const normToken = getAddress(token);
  const normSpender = getAddress(spender);
  if (!isAddress(normToken) || !isAddress(normSpender)) {
    throw new Error('INVALID_ADDRESS');
  }
  return `${normToken}:${normSpender}` as Hash;
};

/**
 * Permit2 上下文 Hook
 * 管理签名 nonce、钱包连接状态和客户端实例
 */
export function usePermit2Context(): Permit2Context {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { data: walletClient } = useWalletClient({ account: address, chainId });
  const publicClient = usePublicClient();

  // 使用 Map 提升查询性能
  const [nonces, setNonces] = useState<Map<Hash, bigint>>(new Map());

  // 引用当前 chainId，用于事件处理
  const currentChainId = useRef(chainId);
  const isInitialized = useRef(false);

  // 防抖存储计时器
  const storageTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // 更新当前链ID引用
  useEffect(() => {
    if (currentChainId.current !== chainId) {
      currentChainId.current = chainId;
      // 只在非初始化状态下重置 nonces
      if (isInitialized.current) {
        setNonces(new Map());
        try {
          localStorage.removeItem(LOCAL_STORAGE_KEY);
        } catch (err) {
          // 忽略本地存储清理错误
        }
      }
    }
  }, [chainId]);

  // 类型安全校验
  const isValidWalletClient = useCallback((client: unknown): client is NonNullable<typeof walletClient> => {
    return !!client &&
      typeof client === 'object' &&
      'signTypedData' in client &&
      'chain' in client &&
      typeof (client as any).chain === 'object' &&
      (client as any).chain !== null &&
      'id' in (client as any).chain;
  }, []);

  // 持久化 nonce 到本地存储
  const persistNonces = useCallback((nonceMap: Map<Hash, bigint>) => {
    if (storageTimeoutRef.current) {
      clearTimeout(storageTimeoutRef.current);
    }
    storageTimeoutRef.current = setTimeout(() => {
      try {
        const data: NonceData = {
          timestamp: Date.now(),
          nonces: Array.from(nonceMap.entries()).map(([key, value]) => [key, value.toString()])
        };
        localStorage.setItem(
          LOCAL_STORAGE_KEY,
          JSON.stringify(data, bigintReplacer)
        );
        // 跨标签页同步 - 自定义事件
        window.dispatchEvent(new CustomEvent<NonceUpdateEvent>(NONCE_UPDATE_EVENT, {
          detail: {
            key: 'all',
            nonce: '0',
            chainId: currentChainId.current
          }
        }));
      } catch (err) {
        // 忽略本地存储持久化错误
      } finally {
        storageTimeoutRef.current = null;
      }
    }, STORAGE_DEBOUNCE_MS);
  }, []);

  // 加载本地存储的nonce数据
  const loadNoncesFromStorage = useCallback(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!saved) return;
      const data = JSON.parse(saved, bigintReviver) as NonceData;
      if (data.timestamp > Date.now() - MAX_NONCE_AGE_MS) {
        setNonces(nonceDataToMap(data));
      } else {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
      }
    } catch (err) {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    }
  }, []);

  // 初始化加载本地nonce
  useEffect(() => {
    if (!isInitialized.current) {
      loadNoncesFromStorage();
      isInitialized.current = true;
    }
  }, [loadNoncesFromStorage]);

  // Nonce更新方法
  const updateNonce = useCallback((
    token: Address,
    spender: Address,
    newNonce: bigint
  ) => {
    try {
      const key = getNonceKey(token, spender);
      setNonces(prev => {
        const current = prev.get(key);
        // 只要 newNonce > 当前缓存，就覆盖
        if (current === undefined || newNonce > current) {
          const newMap = new Map(prev);
          newMap.set(key, newNonce);
          persistNonces(newMap);
          return newMap;
        }
        return prev;
      });
    } catch (err) {
      // 忽略 nonce 更新错误
    }
  }, [persistNonces]);

  // 获取缓存的nonce
  const getCachedNonce = useCallback((
    token: Address,
    spender: Address
  ): bigint | null => {
    try {
      const key = getNonceKey(token, spender);
      return nonces.get(key) ?? null;
    } catch (err) {
      return null;
    }
  }, [nonces]);

  // 断言钱包就绪状态
  const assertReady = useCallback(() => {
    if (!address) throw new Error('WALLET_NOT_CONNECTED');
    if (!isConnected) throw new Error('WALLET_DISCONNECTED');
    if (!walletClient || !isValidWalletClient(walletClient)) throw new Error('WALLET_NOT_READY');
    if (!publicClient) throw new Error('PUBLIC_CLIENT_NOT_READY');
    return {
      address,
      walletClient,
      publicClient
    };
  }, [address, isConnected, walletClient, publicClient, isValidWalletClient]);

  return {
    address: address ?? null,
    chainId,
    isConnected,
    walletClient,
    publicClient,
    nonces,
    updateNonce,
    getCachedNonce,
    assertReady
  };
}
