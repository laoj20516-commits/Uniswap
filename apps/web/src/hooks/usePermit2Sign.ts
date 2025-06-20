// src/hooks/usePermit2Sign.ts
import { useCallback, useRef, useState } from 'react';
import { getAddress, isAddress, SignTypedDataParameters, WalletClient, Hash } from 'viem';
import type { Account } from 'viem';
import { PERMIT2_TYPE, Permit2Message } from '../constants/permit2';
import { usePermit2Builder } from './usePermit2Builder';
import { usePermit2Context } from './usePermit2Context';
import { getPermit2Nonce } from '../utils/permit2';
import { PERMIT2_ABI } from 'uniswap/src/abis/permit2';
import { permit2Address } from '@uniswap/permit2-sdk';
import type { EnhancedPermitSingle, Address } from '../types/permit2';

/**
 * Hook: usePermit2Sign
 * 封装 Permit2 签名逻辑，无 UI，仅返回状态和 sign 函数
 * @param options.force 是否强制每次都弹窗（跳过缓存/allowance 检查）
 */
export function usePermit2Sign(options: { force?: boolean } = {}) {
  const { force = false } = options;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const { address, chainId, walletClient, publicClient, nonces, updateNonce, getCachedNonce, assertReady } = usePermit2Context();
  const buildPermit = usePermit2Builder();

  const sign = useCallback(async (
    token: Address,
    spender: Address,
    amount: bigint,
    deadline?: bigint
  ): Promise<{ signature: Hash; nonce: bigint }> => {
    console.log('[usePermit2Sign] Starting sign process:', {
      token,
      spender,
      amount,
      deadline,
      address,
      chainId
    });

    setIsLoading(true);
    setError(null);

    try {
      // 验证参数
      if (!isAddress(getAddress(token))) {
        throw new Error('INVALID_TOKEN_ADDRESS');
      }
      if (!isAddress(getAddress(spender))) {
        throw new Error('INVALID_SPENDER_ADDRESS');
      }
      if (amount <= 0n) {
        throw new Error('INVALID_AMOUNT');
      }

      // 断言钱包就绪状态
      const { walletClient: client, publicClient: provider, address: walletAddress } = assertReady();

      let nonce: bigint | null;
      if (force) {
        // 强制每次都弹窗：直接从链上获取最新 nonce
        try {
          console.log('[usePermit2Sign] [force] Fetching nonce from contract...');
          const normToken = getAddress(token);
          const normSpender = getAddress(spender);
          nonce = BigInt(
            (await provider.readContract({
              address: getAddress(permit2Address(chainId)),
              abi: PERMIT2_ABI,
              functionName: 'allowance',
              args: [walletAddress, normToken, normSpender]
            }))[2]
          );
          console.log('[usePermit2Sign] [force] Fetched nonce:', { nonce });
        } catch (err) {
          console.error('[usePermit2Sign] [force] Failed to fetch nonce:', err);
          throw new Error('FAILED_TO_FETCH_NONCE');
        }
      } else {
        // 原有逻辑：先查本地缓存，再查链上 allowance
        nonce = getCachedNonce(token, spender);
        console.log('[usePermit2Sign] Current nonce:', { nonce });
        if (nonce === null) {
          try {
            console.log('[usePermit2Sign] Fetching nonce from contract...');
            const normToken = getAddress(token);
            const normSpender = getAddress(spender);
            nonce = BigInt(
              (await provider.readContract({
                address: getAddress(permit2Address(chainId)),
                abi: PERMIT2_ABI,
                functionName: 'allowance',
                args: [walletAddress, normToken, normSpender]
              }))[2]
            );
            console.log('[usePermit2Sign] Fetched nonce:', { nonce });
          } catch (err) {
            console.error('[usePermit2Sign] Failed to fetch nonce:', err);
            throw new Error('FAILED_TO_FETCH_NONCE');
          }
        }
        if (nonce === null) throw new Error('FAILED_TO_FETCH_NONCE');
      }

      // 构建 permit 数据
      const permit = buildPermit({
        chainId,
        token,
        spender,
        amount,
        deadline,
        nonce
      });

      console.log('[usePermit2Sign] Built permit data:', permit);

      // 调用签名前 debug log
      console.log('[Debug] About to call signTypedData', { walletClient, permit, env: process.env.NODE_ENV });
      if (
        process.env.NODE_ENV === 'production' &&
        typeof (walletClient as any)?.signTypedData !== 'function'
      ) {
        throw new Error('signTypedData is not a function in production!');
      }

      // 请求签名
      try {
        console.log('[usePermit2Sign] Requesting signature...');
        const signature = await (client as WalletClient).signTypedData({
          account: walletAddress,
          domain: permit.domain,
          types: PERMIT2_TYPE,
          primaryType: 'PermitSingle',
          message: {
            ...permit.message,
            details: {
              ...permit.message.details,
              expiration: Number(permit.message.details.expiration),
              nonce: Number(permit.message.details.nonce)
            }
          }
        });
        console.log('[usePermit2Sign] Received signature:', signature);

        // 更新 nonce
        updateNonce(token, spender, nonce + 1n);

        return { signature, nonce };
      } catch (err) {
        console.error('[usePermit2Sign] Failed to get signature:', err);
        if (err instanceof Error && err.message.includes('user rejected')) {
          throw new Error('USER_REJECTED_SIGNATURE');
        }
        throw new Error('FAILED_TO_SIGN');
      }
    } catch (err) {
      console.error('[usePermit2Sign] Error in sign process:', err);
      setError(err instanceof Error ? err : new Error('UNKNOWN_ERROR'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [force, address, chainId, walletClient, publicClient, nonces, updateNonce, getCachedNonce, assertReady, buildPermit]);

  return {
    sign,
    isLoading,
    error
  };
}
