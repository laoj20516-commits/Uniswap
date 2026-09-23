/**
 * Token Rankings Service
 *
 * Service for fetching token rankings sorted by 24 hour trading volume
 *
 * ✅ 仅使用本地数据源，不使用 Subgraph
 * Uses only local data source, no Subgraph queries
 *
 * This service reads from local data files (localTokens.json) to get tokens ordered by volumeUSD
 */

import { getLogger } from '../utils/logger.js'
import { shouldScheduleModuleCleanup } from '../utils/shouldScheduleModuleCleanup.js'
import { getLocalTokensByChainId } from '../graphql/services/localDataService.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import type { Chain } from '../types/chain.js'
import { getChainId } from '../graphql/client.js'
import { ALL_NETWORKS_ARG, normalizeChainIdForRest } from '../constants/enabledChains.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getTokenRankingsTTLMs } from './routeCacheTTL.js'
import { loadTokenRankingsConfig } from './config/tokenRankingsConfig.js'
import type { LocalTokenDataSource } from '../types/dataSource.types.js'

const DEFAULT_LIMIT = 100

/**
 * Token data from local data source
 *
 * ✅ 从本地数据源（localTokens.json）获取的 token 数据结构
 * Token data structure from local data source (localTokens.json)
 */
interface TokenData {
  id: string // Format: "chainId:address" or just "address"
  symbol: string | null
  name: string | null
  decimals: number | null
  totalValueLockedUSD: string | null
  volumeUSD: string | null
  priceUSD: string | null
  txCount: string | null
  chain?: Chain // Chain from which this token was fetched
}

/**
 * Extract numeric value from various formats (string, number, object with value property)
 */
function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  if (typeof value === 'number') {
    return value.toString()
  }
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return '0'
}

/**
 * Map local tokens to TokenData and return top by volume.
 * 调用方已通过 getLocalTokensByChainId(chainId) 取得单链或全量，此处仅做映射、过滤、排序、截断。
 */
function mapLocalTokensToTokenDataAndTopByVolume(
  localTokens: LocalTokenDataSource[],
  limit: number = DEFAULT_LIMIT
): TokenData[] {
  return localTokens
    .map((token: LocalTokenDataSource) => {
      const chain: Chain | null =
        (token.chain as Chain) ??
        (token.chainId != null ? getChainFromChainId(Number(token.chainId)) : null)
      const chainIdNum = chain ? getChainId(chain) : null
      const volumeValue =
        (token.market?.volume?.value as string | number | undefined) ||
        (token.market?.volume24H?.value as string | number | undefined) ||
        (token.market?.volume as { value?: string | number } | string | number | undefined) ||
        (token.market?.volume24H as { value?: string | number } | string | number | undefined) ||
        (token as { volumeUSD?: string | number | { value?: string | number } }).volumeUSD ||
        '0'
      const volumeUSD = extractNumericValue(volumeValue)
      const priceValue =
        (token.market?.price?.value as string | number | undefined) ||
        (token.market?.price as { value?: string | number } | string | number | undefined) ||
        token.price ||
        '0'
      const priceUSD = extractNumericValue(priceValue)
      const tvlValue =
        (token.market?.totalValueLocked?.value as string | number | undefined) ||
        (token.market?.totalValueLocked as { value?: string | number } | string | number | undefined) ||
        '0'
      const totalValueLockedUSD = extractNumericValue(tvlValue)
      const address = token.address || (token.id?.includes(':') ? token.id.split(':')[1] : token.id) || ''
      const txCount = (token as { txCount?: string | number }).txCount?.toString() || null
      return {
        id: token.id || (chainIdNum != null ? `${chainIdNum}:${address}` : address),
        symbol: token.symbol || null,
        name: token.name || null,
        decimals: token.decimals ?? null,
        totalValueLockedUSD: totalValueLockedUSD !== '0' ? totalValueLockedUSD : null,
        volumeUSD: volumeUSD !== '0' ? volumeUSD : null,
        priceUSD: priceUSD !== '0' ? priceUSD : null,
        txCount,
        chain: chain ?? undefined,
      }
    })
    .filter((token: TokenData) => {
      const volume = parseFloat(token.volumeUSD || '0')
      return !isNaN(volume) && volume > 0
    })
    .sort((a, b) => {
      const volumeA = parseFloat(a.volumeUSD || '0')
      const volumeB = parseFloat(b.volumeUSD || '0')
      return volumeB - volumeA
    })
    .slice(0, limit)
}

/**
 * Get token rankings for a specific chain or all networks
 * @param chainId - Chain ID string or 'ALL_NETWORKS'
 * @param limit - Maximum number of tokens to return per chain
 * @param config - Optional configuration override
 * @returns Array of token data sorted by 24 hour volume
 */
export async function getTokenRankings(
  chainId: string = ALL_NETWORKS_ARG,
  limit: number = DEFAULT_LIMIT,
  config?: Partial<ReturnType<typeof loadTokenRankingsConfig>>
): Promise<TokenData[]> {
  try {
    const chainIdNorm = normalizeChainIdForRest(chainId)
    // Load configuration
    const fullConfig = config ? { ...loadTokenRankingsConfig(), ...config } : loadTokenRankingsConfig()

    getLogger().info(`getTokenRankings: Starting for chainId=${chainIdNorm}, limit=${limit}`)

    // Build cache key
    const cacheKey = CacheKeys.tokenRankings({ chainId: chainIdNorm, limit })

    // Check cache
    if (fullConfig.enableCache) {
      // Use hasCached to distinguish between cache miss and cached null value
      const { hasCached } = await import('../graphql/utils/graphQLcache.js')
      if (hasCached(cacheKey)) {
        const cached = getCached<TokenData[]>(cacheKey)
        // cached can be null if it was cached as null (negative cache)
        // However, getTokenRankings should never return null (it returns TokenData[] which may be empty)
        // This check is defensive programming to handle edge cases
        if (cached !== null && cached !== undefined) {
          getLogger().debug('getTokenRankings: Cache HIT', { cacheKey, chainId: chainIdNorm, limit, tokenCount: cached.length })
          return cached
        } else {
          // Cached null value (should not happen, but handle defensively)
          getLogger().warn('getTokenRankings: Cached null value detected (unexpected)', { cacheKey, chainId: chainIdNorm, limit })
          // Continue to fetch fresh data instead of returning null
        }
      }
    }

    getLogger().debug('getTokenRankings: Cache MISS, fetching token rankings', {
      cacheKey,
      chainId: chainIdNorm,
      limit,
    })

    // ✅ 统一传 chainId（含 'ALL_NETWORKS'）给 localDataService
    const localTokens = getLocalTokensByChainId(chainIdNorm)
    getLogger().info(`getTokenRankings: Total local tokens for chainId=${chainIdNorm}: ${localTokens.length}`)

    if (localTokens.length === 0) {
      getLogger().warn(`getTokenRankings: No local tokens found for chainId=${chainIdNorm}`)
      return []
    }

    const result = mapLocalTokensToTokenDataAndTopByVolume(localTokens, limit)
    getLogger().info(`getTokenRankings: Returning ${result.length} tokens for chainId=${chainIdNorm}`, {
      totalAvailable: localTokens.length,
      limit,
      resultCount: result.length,
    })

    // Cache the result
    if (fullConfig.enableCache && result.length > 0) {
      try {
        const ttlMs = getTokenRankingsTTLMs(chainIdNorm)
        setCached(cacheKey, result, ttlMs)
        getLogger().debug('getTokenRankings: Cached result', {
          cacheKey,
          chainId: chainIdNorm,
          limit,
          tokenCount: result.length,
          ttlMs,
        })
      } catch (cacheError) {
        // Log cache error but don't fail the request
        getLogger().warn('getTokenRankings: Failed to cache result', {
          cacheKey,
          chainId: chainIdNorm,
          limit,
          error: cacheError instanceof Error ? cacheError.message : String(cacheError),
        })
      }
    }

    return result
  } catch (error) {
    getLogger().error('Error in getTokenRankings:', error)
    throw error
  }
}

/**
 * Clear expired TOKEN_RANKINGS cache entries from unified cache (graphQLcache).
 * Keys are cleared when age >= TTL (TOKEN_RANKINGS_CACHE_TTL, default 5min).
 */
export function cleanupTokenRankingsCache(): void {
  const cleared = cleanupByCacheType('TOKEN_RANKINGS')
  const effectiveConfig = loadTokenRankingsConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    getLogger().debug('TokenRankings: Cleaned expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeTokenRankingsCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    // 注册 Token Rankings 清理策略
    // TTL: 5分钟（TOKEN_RANKINGS），前端轮询: 很少直接轮询，主要通过查询触发
    // 清理间隔: 2分钟（TTL的2/5，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('tokenRankings', {
      interval: getRecommendedCleanupInterval('TOKEN_RANKINGS', {
        frontendPollingInterval: 60 * 1000, // 前端1分钟轮询（如果使用）
      }),
      cleanupFn: cleanupTokenRankingsCache,
      description: 'Token Rankings 缓存清理（2分钟间隔，TTL=5分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）；Jest 内不调度
if (shouldScheduleModuleCleanup()) {
  setTimeout(async () => {
    await initializeTokenRankingsCleanup()
  }, 2000)
}

