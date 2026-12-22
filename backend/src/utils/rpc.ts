import { JsonRpcProvider } from '@ethersproject/providers';
import { getLogger } from './logger.js';
import { ChainId } from '../types/tradingApi.js';
import { ALL_CHAIN_IDS } from '../constants/chainAddresses.js';
import { checkQuickNodeConfig, getOrderedRpcUrls } from './rpcConfig.js';

/**
 * Provider 注入：任意环境下均可为指定 chainId 注入自定义 provider，优先于 getRpcUrl。
 * 用途：单元测试注入 mock；生产/预发也可用于指定自定义 RPC 或代理。
 * 不调用时行为不变，仍走 getRpcUrl → JsonRpcProvider。
 */
let providerOverride: Map<number, JsonRpcProvider | object | null> | null = null;

export function setRpcProviderOverride(
  chainId: number,
  provider: JsonRpcProvider | object | null
): void {
  if (!providerOverride) {providerOverride = new Map();}
  providerOverride.set(chainId, provider);
}

export function clearRpcProviderOverride(): void {
  providerOverride = null;
}

/** @deprecated 使用 setRpcProviderOverride */
export function setRpcProviderOverrideForTesting(
  chainId: number,
  provider: JsonRpcProvider | object | null
): void {
  setRpcProviderOverride(chainId, provider);
}

/** @deprecated 使用 clearRpcProviderOverride */
export function clearRpcProviderOverrideForTesting(): void {
  clearRpcProviderOverride();
}

/**
 * RPC Provider 与 URL 入口（唯一数据源：rpcConfig.getOrderedRpcUrls）
 *
 * 与前端 orderedTransportUrls 完全一致：env → QuickNode → Default → Fallback，由 rpcConfig 统一实现。
 * 使用 getRpcUrl / getRpcProviderByChainId 的功能：Trading API、报价与池子、GraphQL、swap 历史、permit2、脚本等。
 */

/**
 * 初始化 RPC 配置（启动时调用）
 *
 * 在服务器启动时记录 RPC 配置状态；可用性检查基于 getOrderedRpcUrls（与 rpcProxy 同源）。
 */
export function initializeRpcConfig(): void {
  const quicknodeConfig = checkQuickNodeConfig();

  if (quicknodeConfig.configured) {
    getLogger().info(`[rpc] ${quicknodeConfig.message}`);
    getLogger().info(`[rpc] QuickNode will be used in ordered RPC list for supported chains`);
  } else {
    getLogger().info(`[rpc] ${quicknodeConfig.message}`);
    getLogger().info(`[rpc] Fallback RPC URLs will be used (see rpcConfig.ts getOrderedRpcUrls)`);
  }

  const chainsToCheck: ChainId[] = [...ALL_CHAIN_IDS];
  const availableChains: number[] = [];
  const unavailableChains: number[] = [];

  for (const chainId of chainsToCheck) {
    if (hasRpcUrl(chainId)) {
      availableChains.push(chainId);
    } else {
      unavailableChains.push(chainId);
    }
  }

  if (availableChains.length > 0) {
    getLogger().info(`[rpc] RPC available for chains: ${availableChains.join(', ')}`);
  }
  if (unavailableChains.length > 0) {
    getLogger().warn(`[rpc] RPC not available for chains: ${unavailableChains.join(', ')}`);
  }
}

/**
 * 根据 chainId 返回对应的 JsonRpcProvider。
 *
 * 优先级：1) setRpcProviderOverride 注入的 provider；2) getOrderedRpcUrls(chainId)[0] 建 Provider。
 * 与前端 RPC 顺序一致（rpcConfig 唯一数据源）。
 */
export function getRpcProviderByChainId(chainId: ChainId | number, silent = true): JsonRpcProvider | null {
  const chainIdEnum = chainId as ChainId;
  const chainIdNum = Number(chainIdEnum);

  if (providerOverride?.has(chainIdNum)) {
    const override = providerOverride.get(chainIdNum);
    return override as JsonRpcProvider | null;
  }

  const rpcUrl = getRpcUrl(chainId);

  if (!rpcUrl) {
    if (!silent) {
      const loggedChains = (global as any).__rpcWarningLoggedChains || new Set<ChainId>();
      if (!loggedChains.has(chainIdEnum)) {
        getLogger().warn(
          `[rpc] Missing RPC URL for chainId ${chainIdEnum}. ` +
            `getOrderedRpcUrls returned empty. Set RPC_URL_${chainIdEnum} or QUICKNODE_* / fallback in rpcConfig.`
        );
        loggedChains.add(chainIdEnum);
        (global as any).__rpcWarningLoggedChains = loggedChains;
      }
    }
    return null;
  }

  try {
    const network = {
      chainId: chainIdEnum,
      name: `chain-${chainIdEnum}`,
    };
    return new JsonRpcProvider(rpcUrl, network);
  } catch (error) {
    if (!silent) {
      getLogger().error(`Failed to create RPC provider for chainId ${chainIdEnum}:`, error);
    }
    return null;
  }
}

/**
 * 检查指定 chainId 是否有 RPC（override 或 getOrderedRpcUrls 非空）。
 */
export function hasRpcUrl(chainId: ChainId | number): boolean {
  const chainIdNum = Number(chainId);
  if (providerOverride?.has(chainIdNum)) {
    const override = providerOverride.get(chainIdNum);
    return override != null;
  }
  return getOrderedRpcUrls(chainId).length > 0;
}

/**
 * 获取当前链的默认 RPC URL：getOrderedRpcUrls(chainId)[0]（唯一数据源 rpcConfig）。
 *
 * 与前端类型一致：等价于「ChainRPCUrls.http[0]」或 orderedTransportUrls 对应的上游首 URL；返回 string | null（空数组时 null）。
 * setRpcProviderOverride 仅影响 getRpcProviderByChainId，本函数只返回该默认 URL。
 */
export function getRpcUrl(chainId: ChainId | number): string | null {
  const urls: string[] = getOrderedRpcUrls(chainId);
  const defaultUrl = urls[0];
  return defaultUrl ?? null;
}
