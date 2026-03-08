import { JsonRpcProvider } from '@ethersproject/providers';
import logger from './logger.js';
import { ChainId } from '../types/tradingApi.js';
import { ALL_CHAIN_IDS, MAINNET_CHAIN_ID } from '../constants/chainAddresses.js';
import { checkQuickNodeConfig, getDefaultRpcUrl } from './rpcConfig.js';
import {
  getRpcUrl as getRpcUrlFromTokenListBridge,
  isSupportedByTokenListBridge,
} from './rpcFromTokenListBridge.js';

/**
 * RPC Provider 与 URL 入口
 *
 * QuickNode 与 fallback URL 配置见 rpcConfig.ts。
 */

/**
 * 初始化 RPC 配置（启动时调用）
 *
 * ✅ 在服务器启动时记录 RPC 配置状态，帮助用户了解当前配置
 */
export function initializeRpcConfig(): void {
  const quicknodeConfig = checkQuickNodeConfig();

  if (quicknodeConfig.configured) {
    logger.info(`[rpc] ${quicknodeConfig.message}`);
    logger.info(`[rpc] QuickNode will be used as default RPC provider for all supported chains`);
  } else {
    logger.info(`[rpc] ${quicknodeConfig.message}`);
    logger.info(`[rpc] Fallback RPC URLs will be used (see FALLBACK_RPC_URLS in rpcConfig.ts)`);
  }

  // 检查 ALL_CHAIN_IDS 中链的 RPC 可用性；无链时 chainsToCheck 为空数组 ChainId[]
  const chainsToCheck: ChainId[] = [...ALL_CHAIN_IDS]
  const availableChains: number[] = []
  const unavailableChains: number[] = []

  for (const chainId of chainsToCheck) {
    if (hasRpcUrl(chainId)) {
      availableChains.push(chainId)
    } else {
      unavailableChains.push(chainId)
    }
  }

  if (availableChains.length > 0) {
    logger.info(`[rpc] RPC available for chains: ${availableChains.join(', ')}`)
  }
  if (unavailableChains.length > 0) {
    logger.warn(`[rpc] RPC not available for chains: ${unavailableChains.join(', ')}`);
  }
}

/**
 * 根据 chainId 返回对应的 JsonRpcProvider。
 *
 * ✅ 优先级（从高到低）：
 * 1. RPC_URL_{chainId} - 链特定的环境变量
 * 2. RPC_URL - 通用 RPC URL 环境变量
 * 3. MAINNET_RPC_URL - 仅用于 chainId 1 (Ethereum Mainnet)
 * 4. DEFAULT_RPC_URLS[chainId] - 前端定义的默认 RPC URL（与 chainInfo.ts 保持一致）
 *
 * 如果所有来源都未设置，返回 null 而不是抛出错误，允许调用方处理。
 * 如果 silent 为 false，则记录警告日志。
 *
 * @param chainId - 链 ID
 * @param silent - 是否静默模式（不记录警告日志）
 * @returns JsonRpcProvider 实例，如果无法获取 RPC URL 则返回 null
 */
export function getRpcProviderByChainId(chainId: ChainId | number, silent = true): JsonRpcProvider | null {
  const chainIdEnum = chainId as ChainId
  const rpcUrl = getRpcUrl(chainId);

  if (!rpcUrl) {
    if (!silent) {
      const loggedChains = (global as any).__rpcWarningLoggedChains || new Set<ChainId>();
      if (!loggedChains.has(chainIdEnum)) {
        logger.warn(
          `[rpc] Missing RPC URL for chainId ${chainIdEnum}. ` +
          `Tried: RPC_URL_${chainIdEnum}, RPC_URL, MAINNET_RPC_URL (chainId 1 only), token-list-bridge-utils, QuickNode, fallback. ` +
          `Set RPC_URL_${chainIdEnum} or QUICKNODE_* env vars to fix.`
        );
        loggedChains.add(chainIdEnum);
        (global as any).__rpcWarningLoggedChains = loggedChains;
      }
    }
    return null;
  }

  try {
    // ✅ 显式指定 network 配置，避免 "could not detect network" 错误
    // 创建 network 对象，包含 chainId 和 name
    const network = {
      chainId: chainIdEnum,
      name: `chain-${chainIdEnum}`, // 使用 chainId 作为名称，避免网络检测问题
    };

    // ✅ 使用 network 参数创建 provider，避免自动网络检测
    // 这样可以避免 "could not detect network" 错误，即使 RPC 端点无法自动检测网络
    return new JsonRpcProvider(rpcUrl, network);
  } catch (error) {
    if (!silent) {
      logger.error(`Failed to create RPC provider for chainId ${chainIdEnum}:`, error);
    }
    return null;
  }
}

/**
 * 检查指定 chainId 的 RPC URL 是否已配置（包括默认值）
 *
 * @param chainId - 链 ID
 * @returns 如果 RPC URL 可用（环境变量或默认值）则返回 true
 */
export function hasRpcUrl(chainId: ChainId | number): boolean {
  return getRpcUrl(chainId) != null;
}

/**
 * 获取 RPC URL（如果已配置）
 *
 * ✅ 优先级（从高到低）：
 * 1. RPC_URL_{chainId} - 链特定的环境变量
 * 2. RPC_URL - 通用 RPC URL 环境变量
 * 3. MAINNET_RPC_URL - 仅用于 chainId 1 (Ethereum Mainnet)
 * 4. DEFAULT_RPC_URLS[chainId] - 前端定义的默认 RPC URL（与 chainInfo.ts 保持一致）
 *
 * @param chainId - 链 ID
 * @returns RPC URL 字符串，如果无法获取则返回 null
 */
/**
 * 获取 RPC URL
 *
 * 优先级（从高到低）：
 * 1. RPC_URL_{chainId} / RPC_URL / MAINNET_RPC_URL - 环境变量覆盖
 * 2. token-list-bridge-utils getRpcUrl - 对支持的链，与 packages/token-list-bridge-utils 完全对齐
 * 3. getDefaultRpcUrl - QuickNode / rpcConfig.FALLBACK_RPC_URLS（其他链）
 */
export function getRpcUrl(chainId: ChainId | number): string | null {
  const chainIdEnum = chainId as ChainId
  const envKey = `RPC_URL_${chainIdEnum}`;
  const fromEnv =
    process.env[envKey] ||
    process.env.RPC_URL ||
    (chainIdEnum === MAINNET_CHAIN_ID ? process.env.MAINNET_RPC_URL || null : null);
  if (fromEnv) return fromEnv;

  // 对 token-list-bridge-utils 支持的链，直接使用其 getRpcUrl（数值一致，枚举名不同故用 number 再断言）
  if (isSupportedByTokenListBridge(Number(chainIdEnum))) {
    try {
      return getRpcUrlFromTokenListBridge(Number(chainIdEnum) as import('./rpcFromTokenListBridge.js').TokenListBridgeChainId);
    } catch {
      return null;
    }
  }

  return getDefaultRpcUrl(chainIdEnum);
}
