/**
 * Chain Info Service
 *
 * 🎯 使用 UniverseChainInfo 接口提供完整的链配置信息
 * Uses UniverseChainInfo interface to provide complete chain configuration information
 *
 * ✅ 优先从本地数据源获取链信息，然后回退到硬编码配置
 * Prioritizes local data sources, then falls back to hardcoded configuration
 *
 * ✅ 桥接/跨链数据：集成 packages/token-list-bridge-utils 全部能力（bridgeLookup、bridgeChains），
 *    作为链信息 + 跨链桥接数据的统一入口。实际「哪些链参与跨链」由
 *    getConfiguredCrossChainBridgingChainIds()（swappableTokensConfig）控制；
 *    跨链逻辑在 quote、swappable_tokens、bridgeService 中实现。
 *
 * This service provides chain information that matches the frontend UniverseChainInfo structure,
 * ensuring complete consistency between frontend and backend chain configurations.
 *
 * Frontend reference:
 * - packages/uniswap/src/features/chains/types.ts (UniverseChainInfo interface)
 * - packages/uniswap/src/features/chains/chainInfo.ts (UNIVERSE_CHAIN_INFO)
 * Bridge/cross-chain data source: packages/token-list-bridge-utils (constants/bridgeLookup, bridgeChains)
 *
 * @see {@link ../graphql/services/localDataService.ts} `getLocalTokens` 在此仅用于链存在性校验与 chainId 枚举，不用代币行情字段
 */

import type { Chain } from '../types/chain.js'
import type { Maybe } from '../constants/chainAddresses.js'
import {
  getBackendChainInfo,
  getBackendChainInfoFromChainId,
  getNativeCurrencyInfo,
  getWrappedNativeCurrencyInfo,
  type UniverseChainInfo,
  type NativeCurrencyInfo,
  type WrappedNativeCurrencyInfo,
} from '../types/chainInfo.types.js'
import { getChainId } from '../graphql/client.js'
import { getLogger } from '../utils/logger.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { getLocalTokens } from '../graphql/services/localDataService.js'
import { isUniverseChainId } from '../constants/chainAddresses.js'
import { GQL_MAINNET_CHAINS } from '../constants/enabledChains.js'
import {
  BRIDGE_L2_CHAIN_IDS,
  BRIDGED_BASE,
  BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID,
  getBridgeTokenAddressByChainId,
  getBridgedBaseAddressesFlat,
  getBridgeTokenAddressesFlat,
} from '../constants/chainAddresses.js'
/**
 * Get complete chain information for a chain
 *
 * 🎯 返回完全匹配前端 UniverseChainInfo 接口的链信息
 * Returns chain information that fully matches frontend UniverseChainInfo interface
 *
 * @param chain - Chain enum value
 * @param chainId - Optional chain ID (will be derived from chain if not provided)
 * @returns Complete chain information matching frontend UniverseChainInfo structure
 */
export function getChainInfo(chain: Chain, chainId?: number): Partial<UniverseChainInfo> {
  try {
    return getBackendChainInfo(chain, chainId)
  } catch (error) {
    getLogger().error('chainInfoService: Failed to get chain info', {
      chain,
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    throw new Error(`Chain ${chain} (${chainId ?? 'undefined'}) does not have a corresponding chain info in getChainInfo`)
  }
}

/**
 * Get complete chain information from chain ID
 *
 * ✅ 优先从本地数据源验证链是否存在，然后返回链信息
 * Prioritizes local data sources to verify chain exists, then returns chain information
 *
 * 🎯 返回完全匹配前端 UniverseChainInfo 接口的链信息
 * Returns chain information that fully matches frontend UniverseChainInfo interface
 *
 * @param chainId - Chain ID (number)
 * @returns Complete chain information matching frontend UniverseChainInfo structure, or null if chain not found
 */
export function getChainInfoFromChainId(chainId: number): Partial<UniverseChainInfo> | null {
  try {
    // ✅ 1. 优先从本地数据源验证链是否存在
    // Priority 1: Verify chain exists in local data sources
    try {
      const localTokens = getLocalTokens()

      // 检查本地数据中是否有该 chainId 的 token
      // Check if there are tokens with this chainId in local data
      const hasChainInLocalData = localTokens.some((token) => {
        let tokenChainId: number | null = null

        if (token.chainId) {
          tokenChainId = typeof token.chainId === 'number' ? token.chainId : Number.parseInt(String(token.chainId), 10)
        } else if (token.chain) {
          const chainIdValue = getChainId(token.chain as Chain)
          if (chainIdValue !== null && chainIdValue !== undefined) {
            tokenChainId = Number(chainIdValue)
          }
        }

        return tokenChainId === chainId
      })

      // 如果本地数据中没有该链，仍然尝试从硬编码配置获取（可能是新链或测试网）
      // If chain not in local data, still try hardcoded config (might be new chain or testnet)
      const chainInfo = getBackendChainInfoFromChainId(chainId)
      if (chainInfo) {
        // 如果本地数据中有该链，记录日志（可选）
        // If chain exists in local data, log (optional)
        if (hasChainInLocalData && process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug('chainInfoService: Chain found in local data', { chainId })
        }
        return chainInfo
      }
    } catch (error) {
      // 如果从本地数据源获取失败，回退到硬编码配置
      // If getting from local data sources fails, fall back to hardcoded config
      getLogger().debug('chainInfoService: Failed to verify chain in local data, using hardcoded config', {
        chainId,
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // ✅ 2. 回退到硬编码配置
    // Fallback 2: Use hardcoded configuration
    return getBackendChainInfoFromChainId(chainId)
  } catch (error) {
    getLogger().error('chainInfoService: Failed to get chain info from chainId', {
      chainId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Get native currency information for a chain
 *
 * ✅ 完全匹配前端 nativeCurrency 结构
 * Fully matches frontend nativeCurrency structure
 *
 * @param chain - Chain enum value
 * @returns Native currency information matching frontend UniverseChainInfo.nativeCurrency
 */
export function getChainNativeCurrency(chain: Chain): NativeCurrencyInfo {
  try {
    return getNativeCurrencyInfo(chain)
  } catch (error) {
    getLogger().error('chainInfoService: Failed to get native currency info', {
      chain,
      error: error instanceof Error ? error.message : String(error),
    })
    throw new Error(`Chain ${chain} does not have a corresponding native currency`)
  }
}

/**
 * Get wrapped native currency information for a chain
 *
 * ✅ 完全匹配前端 wrappedNativeCurrency 结构
 * Fully matches frontend wrappedNativeCurrency structure
 *
 * @param chain - Chain enum value
 * @returns Wrapped native currency information matching frontend UniverseChainInfo.wrappedNativeCurrency
 */
export function getChainWrappedNativeCurrency(chain: Chain): WrappedNativeCurrencyInfo {
  try {
    return getWrappedNativeCurrencyInfo(chain)
  } catch (error) {
    getLogger().error('chainInfoService: Failed to get wrapped native currency info', {
      chain,
      error: error instanceof Error ? error.message : String(error),
    })
    throw new Error(`Chain ${chain} does not have a corresponding wrapped native currency`)
  }
}

/**
 * Get all supported chains information from local data sources
 *
 * ✅ 优先从本地数据源（unifiedDataSource.json, localTokens.json）获取链信息
 * Prioritizes local data sources (unifiedDataSource.json, localTokens.json) for chain information
 *
 * 🎯 返回所有支持的链的完整信息（匹配前端 UniverseChainInfo 结构）
 * Returns complete information for all supported chains (matching frontend UniverseChainInfo structure)
 *
 * @returns Array of chain information objects matching frontend UniverseChainInfo structure
 */
export function getAllSupportedChainsInfo(): Array<Partial<UniverseChainInfo>> {
  const chainsInfo: Array<Partial<UniverseChainInfo>> = []
  const chainIdsSeen = new Set<number>()

  try {
    // ✅ 1. 优先从本地数据源获取链信息
    // Priority 1: Get chain information from local data sources
    try {
      const localTokens = getLocalTokens()

      // 从本地 tokens 中提取所有唯一的 chainId
      // Extract all unique chainIds from local tokens
      for (const token of localTokens) {
        let chainId: number | null = null

        // 尝试从 token.chainId 获取
        if (token.chainId) {
          chainId = typeof token.chainId === 'number' ? token.chainId : Number.parseInt(String(token.chainId), 10)
        } else if (token.chain) {
          // 从 token.chain 枚举获取 chainId
          const chainIdValue = getChainId(token.chain as Chain)
          if (chainIdValue !== null && chainIdValue !== undefined) {
            chainId = Number(chainIdValue)
          }
        }

        if (chainId && !chainIdsSeen.has(chainId) && isUniverseChainId(chainId)) {
          chainIdsSeen.add(chainId)
          const chain = getChainFromChainId(chainId)
          // 仅包含与前端一致的 GQL 主网链（chainAddresses + enabledChains 为唯一数据源）
          if (chain && (GQL_MAINNET_CHAINS as readonly Chain[]).includes(chain)) {
            const chainInfo = getBackendChainInfo(chain, chainId)
            if (chainInfo) {
              chainsInfo.push(chainInfo)
            }
          }
        }
      }
    } catch (error) {
      getLogger().debug('chainInfoService: Failed to get chains from local data, falling back to hardcoded config', {
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // ✅ 2. 如果本地数据源没有提供足够的链信息，回退到 enabledChains 定义的主网链（与前端一致）
    // Fallback 2: If local data sources don't provide enough chain info, use GQL_MAINNET_CHAINS (enabledChains)
    if (chainsInfo.length === 0) {
      for (const chain of GQL_MAINNET_CHAINS) {
        const chainId = getChainId(chain)
        if (chainIdsSeen.has(chainId)) continue
        chainIdsSeen.add(chainId)
        const chainInfo = getBackendChainInfo(chain, chainId)
        if (chainInfo) chainsInfo.push(chainInfo)
      }
    }

    return chainsInfo
  } catch (error) {
    getLogger().error('chainInfoService: Failed to get all supported chains info', {
      error: error instanceof Error ? error.message : String(error),
    })
    return []
  }
}

/**
 * 与 GET /v1/chains 返回的 `chains` 数组同源；用于 GET /v1/chains/:chainId，避免「列表里没有但单项能查到」与前端主网列表不一致。
 */
export function findSupportedChainInfoFromTradingApiList(chainId: number): Partial<UniverseChainInfo> | null {
  const list = getAllSupportedChainsInfo()
  const hit = list.find((c) => c.id === chainId)
  return hit ?? null
}

/**
 * Get chain information by chain ID (for API responses)
 *
 * 🎯 用于 API 响应，返回完全匹配前端 UniverseChainInfo 接口的链信息
 * For API responses, returns chain information that fully matches frontend UniverseChainInfo interface
 *
 * @param chainId - Chain ID (number)
 * @returns Chain information object matching frontend UniverseChainInfo structure
 * @throws 当 chainId 无法解析为支持的链时
 */
export function getChainInfoForApi(chainId: number): Partial<UniverseChainInfo> {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    throw new Error(`Chain ${chainId} not found in getChainInfoForApi`)
  }
  return getBackendChainInfo(chain, chainId)
}

// ============================================================================
// Bridge / Cross-Chain Data (from packages/token-list-bridge-utils)
// ============================================================================
// 数据源：token-list-bridge-utils (bridgeLookup.ts, bridgeChains.ts)。
// 「哪些链参与跨链」由 getConfiguredCrossChainBridgingChainIds() 控制；实际跨链在 quote、swappable_tokens、bridgeService 实现。

/** 桥接 L2 链 ID 列表（token-list-bridge-utils BRIDGE_L2_CHAIN_IDS），与 chainify/buildList 共用 */
export function getBridgeL2ChainIds(): readonly number[] {
  return BRIDGE_L2_CHAIN_IDS as readonly number[]
}

/** 桥接 base 常量（POL/BNB/MATIC 等跨链地址），与前端 BRIDGED_BASE 一致 */
export const BRIDGED_BASE_CONST = BRIDGED_BASE

/** 按 chainId 获取该链的桥接 base 地址列表（只读） */
export function getBridgedBaseAddressesByChainId(chainId: number): readonly string[] {
  const list = BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID[chainId]
  return list ?? ([] as readonly string[])
}

/** 按 chainId + tokenType 获取桥接代币地址（USDC/USDT/WETH 等） */
export function getBridgeTokenAddress(chainId: number, tokenType: string): string | undefined {
  return getBridgeTokenAddressByChainId(chainId, tokenType)
}

/** 按 Chain 或 chainId + tokenType 获取桥接代币地址，供 quote、addresses 等调用（与 chainAddresses.getBridgeTokenAddressByChainTypeSafe 语义一致） */
export function getBridgeTokenAddressByChain(chainOrChainId: Chain | number, tokenType: string): string | undefined {
  const chainId = typeof chainOrChainId === 'number' ? chainOrChainId : getChainId(chainOrChainId)
  return getBridgeTokenAddress(chainId, tokenType)
}

/** 所有桥接 base 地址扁平列表（去重）；来自 chainAddresses */
export { getBridgedBaseAddressesFlat }
/** 所有桥接代币地址扁平列表；来自 chainAddresses */
export { getBridgeTokenAddressesFlat }

/** 判断地址是否为桥接 base 地址（POL/BNB/MATIC 等跨链），忽略大小写 */
export function isBridgedBaseAddress(address: Maybe<string>): boolean {
  if (!address || typeof address !== 'string') return false
  const lower = address.trim().toLowerCase()
  return getBridgedBaseAddressesFlat().some((a: string) => a.toLowerCase() === lower)
}

/** 判断地址是否为已知桥接代币地址（BRIDGE_TOKEN_LOOKUP 中），忽略大小写 */
export function isBridgeTokenAddress(address: Maybe<string>): boolean {
  if (!address || typeof address !== 'string') return false
  const lower = address.trim().toLowerCase()
  return getBridgeTokenAddressesFlat().some((a: string) => a.toLowerCase() === lower)
}
