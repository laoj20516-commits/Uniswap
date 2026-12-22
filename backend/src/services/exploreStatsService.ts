/**
 * Explore Stats Service
 *
 * Service for fetching explore statistics (top pools and tokens) for the REST API
 * while reusing shared GraphQL-layer helpers:
 * - `graphql/services/localDataService` for pool/token snapshots
 * - `graphql/services/tokenMarketService` for price history
 * - `graphql/services/tokenProjectService` for token metadata
 * - `graphql/utils/graphQLcache` for unified cache behavior
 */

import { getLogger } from '../utils/logger.js'
import type { Chain } from '../types/chain.js'
import type { ProtocolVersion, SafetyLevel } from '../types/graphql.js'
import { ProtocolVersion as ProtocolVersionEnum, Currency as CurrencyEnum } from '../types/graphql.js'
import type {
  V2Pair,
  V3Pool,
  V4Pool,
  PoolStats,
  PoolStatsV2,
  PoolStatsV3,
  PoolStatsV4,
  BasePoolStats,
  ExploreStatsResponse,
  PoolTokenData,
  PoolQueryResult,
  LocalTokenData,
  PoolDataInput,
  PoolDataInputRawObjectWrapper,
  LocalPoolData,
  PriceHistory,
} from './exploreStatsService.types.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { validateChain } from '../graphql/utils/validation.js'
import { getMultipleTokenProjectData, type TokenProjectData } from '../graphql/services/tokenProjectService.js'
import { getProxiedImageUrl } from '../utils/getTokenProject.js'
import { getLocalPoolsByChainId, getLocalTokensByChainId, getLocalTokenForLookup } from '../graphql/services/localDataService.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { validateExploreStatsResponseLightweight } from './exploreStatsValidation.js'
import {
  getCached,
  setCached,
  getCachedStaleAware,
  getCachedPreferRedis,
  hasCached,
  isRedisCachePrimaryEnabled,
} from '../graphql/utils/graphQLcache.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../graphql/utils/currencyResolver.js'
import { getExploreStatsTTLMs } from './routeCacheTTL.js'
import {
  DEFAULT_EXPLORE_STATS_CONFIG,
  type ExploreStatsConfig,
  loadExploreStatsConfig,
  isPriceHistoryEnabled,
  isPriceHistoryGraphQLFallbackEnabled,
  isMultiPeriodVolumeIncluded,
  isBoostedAprIncluded,
} from './config/exploreStatsConfig.js'
import { extractNumericValue, toFiniteNonNegativeOrDefault } from './exploreStatsNumeric.js'
import {
  getTokenVolumeForExplore,
  getTokenTVLForExplore,
  tokenPassesExploreActivityFilter,
} from './exploreStatsTokenFilter.js'
import { convertToPriceHistory } from './exploreStatsPriceHistory.js'
import { loadProtocolStatsConfig } from './config/protocolStatsConfig.js'
import {
  buildEmbeddedTransactionStats,
  buildTopTokensEmbedded,
  collectTransactionsForExploreSnapshot,
  DEFAULT_TOP_BUCKET_LIMIT,
  loadExplorerEmbeddedProtocolCharts,
} from './exploreStatsEmbeddedProtoFields.js'
import { getTokenPriceHistory } from '../graphql/services/tokenMarketService.js'
import {
  collectProjectIdsForPrefetch,
  scheduleTokenProjectTokensPrefetch,
} from '../graphql/services/tokenProjectTokensPrefetch.js'
import { createChainApolloClient } from '../graphql/client.js'
import {
  GET_POOL_DAY_DATA_QUERY,
  GET_POOL_QUERY,
  GET_V2_PAIR_DAY_DATA_QUERY,
  GET_V2_PAIR_QUERY,
  GET_V4_POOL_DAY_DATA_QUERY,
  GET_V4_POOL_QUERY,
} from '../graphql/queries/poolQueries.js'

/** In-flight SWR refresh per exploreStats cache key (dedupe concurrent stale hits). */
const exploreStatsStaleRevalidateInFlight = new Map<string, Promise<void>>()

/** Test-only: reset in-flight SWR dedupe map between Jest cases. */
export function clearExploreStatsStaleRevalidateInFlightForTests(): void {
  exploreStatsStaleRevalidateInFlight.clear()
}

/** Test-only: await all in-flight SWR background refreshes. */
export async function flushExploreStatsStaleRevalidateForTests(): Promise<void> {
  await Promise.all([...exploreStatsStaleRevalidateInFlight.values()])
}

function scheduleExploreStatsStaleRevalidate(
  cacheKey: string,
  chainIdParam: string | undefined,
  config: ExploreStatsConfig
): void {
  if (exploreStatsStaleRevalidateInFlight.has(cacheKey)) {
    return
  }
  const p = (async () => {
    try {
      await getExploreStats(chainIdParam, config, { skipCacheRead: true })
    } catch (e) {
      getLogger().warn('getExploreStats: stale-while-revalidate background refresh failed', {
        cacheKey,
        error: e instanceof Error ? e.message : String(e),
      })
    }
  })()
  exploreStatsStaleRevalidateInFlight.set(cacheKey, p)
  void p.finally(() => {
    exploreStatsStaleRevalidateInFlight.delete(cacheKey)
  })
}
import { HistoryDuration as HistoryDurationType } from '../types/graphql.js'
import { ALL_NETWORKS_ARG, isAllNetworksRequest, normalizeChainIdForRest } from '../constants/enabledChains.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js'

type HistoryDuration = (typeof HistoryDurationType)[keyof typeof HistoryDurationType]

// HistoryDuration enum values: HOUR = 1/24, DAY = 1, WEEK = 7, MONTH = 30, YEAR = 365

function parseExploreStatsPositiveIntEnv(name: string, fallback: number, max: number): number {
  const raw = process.env[name]
  if (raw == null || raw === '') {
    return fallback
  }
  const n = parseInt(raw, 10)
  if (!Number.isFinite(n) || n < 1) {
    return fallback
  }
  return Math.min(n, max)
}

/**
 * Avoid hundreds of parallel price-history fetches (each token runs 5 durations + optional CoinGecko),
 * which can exhaust sockets / rate limits and leave Explore stuck after "Fetching stats from local data".
 * Override with EXPLORE_STATS_PRICE_HISTORY_TOKEN_BATCH_SIZE (default 6, max 64).
 */
const EXPLORE_STATS_PRICE_HISTORY_TOKEN_BATCH_SIZE = parseExploreStatsPositiveIntEnv(
  'EXPLORE_STATS_PRICE_HISTORY_TOKEN_BATCH_SIZE',
  6,
  64
)

/** Parallel boosted-APR reward lookups per batch. Override EXPLORE_STATS_REWARDS_BATCH_SIZE (default 12, max 128). */
const EXPLORE_STATS_REWARDS_BATCH_SIZE = parseExploreStatsPositiveIntEnv(
  'EXPLORE_STATS_REWARDS_BATCH_SIZE',
  12,
  128
)

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (value && typeof value === 'object' && 'value' in (value as Record<string, unknown>)) {
    return parseFiniteNumber((value as Record<string, unknown>).value)
  }
  return null
}

async function calculatePoolLiquidityChange24hPercent(pool: PoolStats): Promise<number> {
  const fromPool = parseFiniteNumber(pool.totalLiquidityPercentChange24h?.value)
  if (fromPool !== null) {
    return fromPool
  }

  const protocol = pool.protocolVersion
  const chain = pool.chain
  const poolId = ('poolId' in pool && pool.poolId ? pool.poolId : pool.address).toLowerCase()
  const currentTvl = parseFiniteNumber(pool.totalLiquidity?.value) ?? 0

  try {
    if (protocol === 'V2') {
      const client = createChainApolloClient(chain, ProtocolVersionEnum.V2)
      const currentResult = await client.query({
        query: GET_V2_PAIR_QUERY,
        variables: { pairId: poolId },
        fetchPolicy: 'network-only',
      })
      const latestTvl =
        parseFiniteNumber((currentResult.data as { pair?: { reserveUSD?: unknown } } | undefined)?.pair?.reserveUSD) ??
        currentTvl
      const dayResult = await client.query({
        query: GET_V2_PAIR_DAY_DATA_QUERY,
        variables: { pairId: poolId, days: 2 },
        fetchPolicy: 'network-only',
      })
      const dayData = (dayResult.data as { pairDayDatas?: Array<{ reserveUSD?: unknown }> } | undefined)?.pairDayDatas ?? []
      const tvl24hAgo = dayData.length > 1 ? parseFiniteNumber(dayData[1]?.reserveUSD) ?? 0 : 0
      if (tvl24hAgo === 0) {
        return 0
      }
      const percent = ((latestTvl - tvl24hAgo) / tvl24hAgo) * 100
      return Number.isFinite(percent) ? percent : 0
    }

    if (protocol === 'V4') {
      const client = createChainApolloClient(chain, ProtocolVersionEnum.V4)
      const currentResult = await client.query({
        query: GET_V4_POOL_QUERY,
        variables: { poolId },
        fetchPolicy: 'network-only',
      })
      const latestTvl =
        parseFiniteNumber(
          (currentResult.data as { pool?: { totalValueLockedUSD?: unknown } } | undefined)?.pool?.totalValueLockedUSD,
        ) ?? currentTvl
      const dayResult = await client.query({
        query: GET_V4_POOL_DAY_DATA_QUERY,
        variables: { poolId, days: 2 },
        fetchPolicy: 'network-only',
      })
      const dayData = (dayResult.data as { poolDayDatas?: Array<{ tvlUSD?: unknown }> } | undefined)?.poolDayDatas ?? []
      const tvl24hAgo = dayData.length > 1 ? parseFiniteNumber(dayData[1]?.tvlUSD) ?? 0 : 0
      if (tvl24hAgo === 0) {
        return 0
      }
      const percent = ((latestTvl - tvl24hAgo) / tvl24hAgo) * 100
      return Number.isFinite(percent) ? percent : 0
    }

    // V3
    const client = createChainApolloClient(chain, ProtocolVersionEnum.V3)
    const currentResult = await client.query({
      query: GET_POOL_QUERY,
      variables: { poolId },
      fetchPolicy: 'network-only',
    })
    const latestTvl =
      parseFiniteNumber((currentResult.data as { pool?: { totalValueLockedUSD?: unknown } } | undefined)?.pool?.totalValueLockedUSD) ??
      currentTvl
    const dayResult = await client.query({
      query: GET_POOL_DAY_DATA_QUERY,
      variables: { poolId, days: 2 },
      fetchPolicy: 'network-only',
    })
    const dayData = (dayResult.data as { poolDayDatas?: Array<{ tvlUSD?: unknown }> } | undefined)?.poolDayDatas ?? []
    const tvl24hAgo = dayData.length > 1 ? parseFiniteNumber(dayData[1]?.tvlUSD) ?? 0 : 0
    if (tvl24hAgo === 0) {
      return 0
    }
    const percent = ((latestTvl - tvl24hAgo) / tvl24hAgo) * 100
    return Number.isFinite(percent) ? percent : 0
  } catch (error) {
    getLogger().debug('getExploreStats: liquidity 24h fallback compute failed, using 0', {
      chain,
      poolId,
      protocol,
      error: error instanceof Error ? error.message : String(error),
    })
    return 0
  }
}

/**
 * Lightweight ranking key for `LocalPoolData` (no GraphQL cache / `getLocalTokenForLookup`).
 * For `ALL_NETWORKS`, `getLocalPoolsByChainId` returns the full universe; ranking first and
 * only then running `transformPoolToPoolStats` avoids O(N) heavy transforms (previously felt
 * like a hang in Jest / dev).
 */
function extractExploreLocalPoolRankScore(localPool: LocalPoolData, sortPoolsByTvl: boolean): number {
  if (sortPoolsByTvl) {
    const totalLiquidityStr =
      extractNumericValue(localPool.totalLiquidity) ||
      extractNumericValue(localPool.totalValueLockedUSD) ||
      ''
    const totalLiquidity = totalLiquidityStr ? parseFloat(totalLiquidityStr) : 0
    return isNaN(totalLiquidity) || !isFinite(totalLiquidity) ? 0 : totalLiquidity
  }
  const volume24hStr =
    extractNumericValue(localPool.volumeUSD) ||
    extractNumericValue(localPool.volume24h) ||
    ''
  const volume24h = volume24hStr ? parseFloat(volume24hStr) : NaN
  if (isNaN(volume24h) || !isFinite(volume24h) || volume24h === 0) {
    return 0
  }
  return volume24h
}

/**
 * Fetch price history for a token and convert to PriceHistory format
 *
 * @param chain Chain enum
 * @param tokenAddress Token address
 * @param duration HistoryDuration enum (HOUR, DAY, WEEK, MONTH, YEAR)
 * @param config ExploreStatsConfig to check if price history should be fetched
 * @returns PriceHistory object or null
 */
async function fetchPriceHistoryForToken(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  config: ExploreStatsConfig
): Promise<PriceHistory | null> {
  // Check if price history should be included
  if (!isPriceHistoryEnabled(config)) {
    return null
  }

  try {
    // Fetch price history from tokenMarketService (local first; GraphQL fallback when enabled and local empty)
    const priceHistoryData = await getTokenPriceHistory(
      chain,
      tokenAddress,
      duration,
      CurrencyEnum.Usd,
      { allowGraphQLFallback: isPriceHistoryGraphQLFallbackEnabled(config) }
    )

    if (!priceHistoryData || priceHistoryData.length < 2) {
      return null
    }

    // Convert to PriceHistory format
    const dataPoints = priceHistoryData.map(item => ({
      timestamp: item.timestamp,
      value: item.value,
    }))

    return convertToPriceHistory(dataPoints)
  } catch (error) {
    if (config.enableDetailedLogging) {
      getLogger().debug('fetchPriceHistoryForToken: Error fetching price history', {
        chain,
        tokenAddress,
        duration,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return null
  }
}

/**
 * Convert chainId string to Chain enum
 */
function chainIdToChain(chainId: string): Chain | null {
  if (chainId === ALL_NETWORKS_ARG) {
    return null // null means all networks
  }

  const chainIdNum = parseInt(chainId, 10)
  if (isNaN(chainIdNum)) {
    try {
      return validateChain(chainId, 'chain')
    } catch {
      return null
    }
  }

  return getChainFromChainId(chainIdNum)
}

function parseValidChain(value: string | Chain | null | undefined): Chain | null {
  if (!value || typeof value !== 'string') {
    return null
  }
  try {
    return validateChain(value, 'chain')
  } catch {
    return null
  }
}


/**
 * Extract pool data from wrapper objects (handles { pair?: V2Pair } | { pool?: V3Pool | V4Pool } | direct pool data)
 * This function normalizes different data formats (kept for compatibility, but now primarily uses localDataService)
 */
function extractPoolFromWrapper(
  item: PoolQueryResult | LocalPoolData | V2Pair | V3Pool | V4Pool,
  protocolVersion?: 'V2' | 'V3' | 'V4'
): V2Pair | V3Pool | V4Pool | LocalPoolData | null {
  // If it's LocalPoolData (has chainId), return as-is
  if ('chainId' in item && typeof item.chainId === 'number') {
    return item as LocalPoolData
  }

  // Handle wrapper objects with 'pair' field (V2)
  if ('pair' in item && item.pair) {
    return item.pair as V2Pair
  }

  // Handle wrapper objects with 'pool' field (V3/V4)
  if ('pool' in item && item.pool) {
    return item.pool as V3Pool | V4Pool
  }

  // Handle direct pool data
  if ('protocolVersion' in item) {
    const version = item.protocolVersion
    // Use string comparison to handle both enum and string literal types
    // Convert enum to string for comparison to avoid type narrowing issues
    const versionStr = version === ProtocolVersionEnum.V2 ? 'V2' : version === ProtocolVersionEnum.V3 ? 'V3' : version === ProtocolVersionEnum.V4 ? 'V4' : String(version)
    if (versionStr === 'V2') {
      return item as V2Pair
    }
    if (versionStr === 'V3') {
      return item as V3Pool
    }
    if (versionStr === 'V4') {
      return item as V4Pool
    }
  }

  // Type guard: check if it's a V2Pair (no poolId, no feeTier)
  if (!('poolId' in item) && !('feeTier' in item)) {
    return item as V2Pair
  }

  // Type guard: check if it's a V3Pool (has feeTier, no poolId)
  if ('feeTier' in item && !('poolId' in item)) {
    return item as V3Pool
  }

  // Type guard: check if it's a V4Pool (has poolId)
  if ('poolId' in item) {
    return item as V4Pool
  }

  // If protocolVersion is specified, try to cast accordingly
  if (protocolVersion === 'V2') {
    return item as V2Pair
  }
  if (protocolVersion === 'V3') {
    return item as V3Pool
  }
  if (protocolVersion === 'V4') {
    return item as V4Pool
  }

  // Fallback: assume it's a pool-like structure
  return item as V3Pool | V4Pool
}

/**
 * Transform LocalPoolData (from localPools.json) to PoolStats
 * This function handles the actual structure from localPools.json
 */
function transformLocalPoolDataToPoolStats(localPool: LocalPoolData, chain: Chain): PoolStats | PoolStatsV2 | PoolStatsV3 | PoolStatsV4 | null {
  // Extract numeric values from LocalPoolData structure
  // Use empty string fallback to detect missing data (parseFloat('') returns NaN)
  const totalLiquidityStr = extractNumericValue(localPool.totalLiquidity) ||
    extractNumericValue(localPool.totalValueLockedUSD) ||
    ''
  const totalLiquidity = totalLiquidityStr ? parseFloat(totalLiquidityStr) : 0
  // Validate: if parseFloat returns NaN or invalid value, use 0
  const totalLiquidityValid = isNaN(totalLiquidity) || !isFinite(totalLiquidity) ? 0 : totalLiquidity

  // Extract volume24h - return undefined if not available (frontend expects undefined to show '-')
  const volume24hStr = extractNumericValue(localPool.volumeUSD) ||
    extractNumericValue(localPool.volume24h) ||
    ''
  const volume24h = volume24hStr ? parseFloat(volume24hStr) : NaN
  const volume24hValid = (isNaN(volume24h) || !isFinite(volume24h) || volume24h === 0) ? undefined : volume24h
  const liquidityChange24hStr = extractNumericValue(localPool.totalLiquidityPercentChange24h) || ''
  const liquidityChange24h = liquidityChange24hStr ? parseFloat(liquidityChange24hStr) : NaN
  const liquidityChange24hValid = isNaN(liquidityChange24h) || !isFinite(liquidityChange24h) ? undefined : liquidityChange24h

  // Extract volume30d - calculate from 24h volume if not available
  // Strategy: Use volumeUSD (24h) * 30 as an estimate for 30-day volume
  // This is a reasonable approximation when historical data is not available
  let volume30dValid: number | undefined = undefined

  // First, try to get volume30d directly from data
  const volume30dStr = extractNumericValue(localPool.volume30d) || ''
  if (volume30dStr) {
    const volume30d = parseFloat(volume30dStr)
    if (!isNaN(volume30d) && isFinite(volume30d) && volume30d > 0) {
      volume30dValid = volume30d
    }
  }

  // If volume30d is not available, estimate from 24h volume
  if (volume30dValid === undefined && volume24hValid !== undefined && volume24hValid > 0) {
    // Estimate 30-day volume = 24h volume * 30
    // This assumes consistent daily volume, which is a reasonable approximation
    const estimated30dVolume = volume24hValid * 30
    // Only use estimate if it's reasonable (not NaN, finite, positive)
    if (isFinite(estimated30dVolume) && estimated30dVolume > 0) {
      volume30dValid = estimated30dVolume
    }
  }

  // Extract and sanitize addresses
  const extractAddress = (addr: string | undefined | null, protocolVersion?: 'V2' | 'V3' | 'V4'): string | null => {
    if (!addr) {return null}
    const cleanAddr = addr.includes(':') ? addr.split(':').pop() || addr : addr
    const sanitized = AddressValidator.sanitizePool(cleanAddr, protocolVersion) || AddressValidator.sanitize(cleanAddr)
    return sanitized
  }

  const protocolVersion = localPool.protocolVersion as ProtocolVersion | 'V2' | 'V3' | 'V4' | undefined
  const poolId = extractAddress(localPool.id || localPool.address, protocolVersion as 'V2' | 'V3' | 'V4' | undefined) || ''
  const poolAddress = extractAddress(localPool.address || localPool.id, protocolVersion as 'V2' | 'V3' | 'V4' | undefined) || ''

  // Extract token data from LocalPoolData structure
  const extractTokenDataFromLocal = (token: LocalPoolData['token0'], chain: Chain): BasePoolStats['token0'] => {
    if (!token) {return null}
    const tokenId = extractAddress(token.id || token.address)
    const tokenAddress = extractAddress(token.address || token.id)
    if (!tokenId || !tokenAddress) {return null}

    // Try to get logoUrl from multiple sources with priority:
    // 1. token.project?.logoUrl (from localPool data)
    // 2. token.project?.logo?.url (from localPool data)
    // 3. localTokens.json (fallback)
    let originalLogoUrl = token.project?.logoUrl || token.project?.logo?.url || null

    // If no logoUrl found in pool data, try to get it from cache or localTokens.json
    if (!originalLogoUrl) {
      try {
        // ✅ 优先级 1: 检查 GraphQL token 缓存（复用 GraphQL 的 token 缓存）
        // Priority 1: Check GraphQL token cache (reuse GraphQL's token cache)
        let logoUrlFromCache: string | null = null
        try {
          // 先解析为 Currency，再按 isNativeCurrency 精准分支（与 quote、convert、getLogoUrlForToken 一致）
          let addressForGraphQLCache: string | undefined = tokenAddress
          const currency = currencyFromChainAndAddress(chain, tokenAddress)
          if (currency !== null && isNativeCurrency(currency)) {
            addressForGraphQLCache = ''
          } else {
            addressForGraphQLCache = AddressValidator.normalizeToken(chain, tokenAddress) || AddressValidator.normalizeNative(chain, tokenAddress) || tokenAddress
          }

          // 构建 GraphQL token 缓存键（与 Query.token / resolveFieldCache 一致：CacheKeys.query({ field: 'token', chain, address })）
          const graphQLCacheKey = CacheKeys.query({ field: 'token', chain, address: addressForGraphQLCache })

          if (hasCached(graphQLCacheKey)) {
            const cachedToken = getCached<any>(graphQLCacheKey)
            if (cachedToken && typeof cachedToken === 'object') {
              // 从缓存的 Token 对象中提取 logo URL
              // 检查 project.logo?.url 或 project.logoURI
              if (cachedToken.project?.logo?.url) {
                logoUrlFromCache = cachedToken.project.logo.url
              } else if (cachedToken.project?.logoURI) {
                logoUrlFromCache = cachedToken.project.logoURI
              } else if (cachedToken.logoURI) {
                logoUrlFromCache = cachedToken.logoURI
              }
            }
          }
        } catch (graphQLCacheError) {
          // GraphQL 缓存检查失败，继续使用原有逻辑
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug('extractTokenDataFromLocal: GraphQL cache check failed, using fallback', {
              chain,
              tokenAddress,
              error: graphQLCacheError instanceof Error ? graphQLCacheError.message : String(graphQLCacheError),
            })
          }
        }

        // 如果从缓存获取到 logo URL，使用它
        if (logoUrlFromCache) {
          originalLogoUrl = logoUrlFromCache
        } else {
          // ✅ 优先级 2: 从本地数据源获取（回退）
          // Priority 2: Get from local data source (fallback)
          const localToken = getLocalTokenForLookup(chain, tokenAddress)
          if (localToken) {
            // Priority: project.logoURI > token.logoURI
            originalLogoUrl = localToken.project?.logoURI || localToken.logoURI || null
          }
        }
      } catch (error) {
        // Silently fail - logoUrl is optional
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug('extractTokenDataFromLocal: Failed to get logo from cache or localTokens.json', {
            chain,
            tokenAddress,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    }

    const logoUrl = originalLogoUrl ? getProxiedImageUrl(originalLogoUrl) : null

    // ✅ 验证并规范化 decimals 字段（确保不是 NaN）
    let decimals: number | undefined = undefined
    if (token.decimals !== null && token.decimals !== undefined) {
      const decValue = typeof token.decimals === 'number'
        ? token.decimals
        : (typeof token.decimals === 'string' ? parseInt(token.decimals, 10) : undefined)
      // ✅ 严格验证：确保是有效的整数（0-255）
      if (decValue !== undefined && typeof decValue === 'number' && !isNaN(decValue) && isFinite(decValue) && decValue >= 0 && decValue <= 255) {
        decimals = Math.floor(decValue)
      }
    }

    return {
      id: tokenId,
      address: tokenAddress,
      symbol: token.symbol,
      name: token.name,
      decimals, // 现在保证是有效的整数或 undefined，不会是 NaN
      logoUrl,
    }
  }

  // Extract token data
  const token0 = extractTokenDataFromLocal(localPool.token0, chain)
  const token1 = extractTokenDataFromLocal(localPool.token1, chain)

  // Base pool stats (without token0/token1, they will be added per version)
  const baseStats: Omit<BasePoolStats, 'protocolVersion' | 'poolId' | 'feeTier' | 'hook' | 'token0' | 'token1' | 'boostedApr' | 'volume30Day' | 'volume1Day'> & { volume1Day?: { value: string } | undefined; volume30Day?: { value: string } | undefined } = {
    id: poolId || AddressValidator.normalize(chain, NATIVE_ADDRESS_FOR_TRADING_API) || '',
    chain: chain || localPool.chain,
    address: poolAddress || AddressValidator.normalize(chain,NATIVE_ADDRESS_FOR_TRADING_API) || '',
    totalLiquidity: {
      value: totalLiquidityValid.toString(),
    },
    totalLiquidityPercentChange24h: liquidityChange24hValid !== undefined ? {
      value: liquidityChange24hValid.toString(),
    } : undefined,
    volume1Day: volume24hValid !== undefined ? {
      value: volume24hValid.toString(),
    } : undefined,
    volume30Day: volume30dValid !== undefined ? {
      value: volume30dValid.toString(),
    } : undefined,
    txCount: localPool.txCount || 0,
  }

  // Convert protocolVersion to string for comparison to avoid type narrowing issues
  const protocolVersionStr = protocolVersion === ProtocolVersionEnum.V2 ? 'V2'
    : protocolVersion === ProtocolVersionEnum.V3 ? 'V3'
    : protocolVersion === ProtocolVersionEnum.V4 ? 'V4'
    : String(protocolVersion)

  // Handle V2
  if (protocolVersionStr === 'V2') {
    return {
      ...baseStats,
      protocolVersion: 'V2',
      token0,
      token1,
    } as PoolStatsV2
  }

  // Handle V3
  if (protocolVersionStr === 'V3') {
    // ✅ 验证并规范化 feeTier 字段（确保不是 NaN 或 null）
    // 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
    // Percent 构造函数需要整数（BigInt），不能是浮点数、NaN 或 null
    let feeTier: number | null = null
    if (localPool.feeTier !== null && localPool.feeTier !== undefined) {
      const feeTierValue = typeof localPool.feeTier === 'string'
        ? parseFloat(localPool.feeTier)
        : (typeof localPool.feeTier === 'number' ? localPool.feeTier : NaN)

      // ✅ 严格验证：确保是有效的数字（不是 NaN 或 Infinity）
      if (!isNaN(feeTierValue) && isFinite(feeTierValue) && feeTierValue >= 0) {
        // 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
        // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
        if (feeTierValue < 1) {
          const result = feeTierValue * 10000
          if (!isNaN(result) && isFinite(result)) {
            feeTier = Math.round(result)
          }
        } else {
          feeTier = Math.round(feeTierValue)
        }
      }
    }

    // ✅ 如果无法解析或无效，使用默认值而不是 null
    // 前端需要整数用于 BigInt 转换，null 会导致错误
    const finalFeeTier = feeTier !== null && !isNaN(feeTier) && isFinite(feeTier) ? feeTier : 3000 // 默认值 0.3%

    return {
      ...baseStats,
      protocolVersion: 'V3',
      feeTier: finalFeeTier,
      token0,
      token1,
    } as PoolStatsV3
  }

  // Handle V4
  if (protocolVersionStr === 'V4') {
    // ✅ 验证并规范化 feeTier 字段（确保不是 NaN 或 null）
    // 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
    // Percent 构造函数需要整数（BigInt），不能是浮点数、NaN 或 null
    let feeTier: number | null = null
    if (localPool.feeTier !== null && localPool.feeTier !== undefined) {
      const feeTierValue = typeof localPool.feeTier === 'string'
        ? parseFloat(localPool.feeTier)
        : (typeof localPool.feeTier === 'number' ? localPool.feeTier : NaN)

      // ✅ 严格验证：确保是有效的数字（不是 NaN 或 Infinity）
      if (!isNaN(feeTierValue) && isFinite(feeTierValue) && feeTierValue >= 0) {
        // 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
        // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
        if (feeTierValue < 1) {
          const result = feeTierValue * 10000
          if (!isNaN(result) && isFinite(result)) {
            feeTier = Math.round(result)
          }
        } else {
          feeTier = Math.round(feeTierValue)
        }
      }
    }

    // ✅ 如果无法解析或无效，使用默认值而不是 null
    // 前端需要整数用于 BigInt 转换，null 会导致错误
    const finalFeeTier = feeTier !== null && !isNaN(feeTier) && isFinite(feeTier) ? feeTier : 3000 // 默认值 0.3%

    const v4PoolId = localPool.poolId ? extractAddress(localPool.poolId, 'V4') : poolId

    const extractHookData = (hook: LocalPoolData['hook']): PoolStatsV4['hook'] => {
      if (!hook) {return null}
      // Hook addresses are standard Ethereum addresses (42 chars), not V4 pool hashes (64 chars)
      const hookId = extractAddress(hook.id || hook.address, 'V3') // Use V3 for standard address format
      const hookAddress = extractAddress(hook.address || hook.id, 'V3') // Use V3 for standard address format
      if (!hookId || !hookAddress) {return null}
      return { id: hookId, address: hookAddress }
    }

    return {
      ...baseStats,
      protocolVersion: 'V4',
      poolId: v4PoolId || poolId,
      feeTier: finalFeeTier, // 使用验证后的 feeTier，确保不是 null 或 NaN
      hook: extractHookData(localPool.hook),
      token0,
      token1,
    } as PoolStatsV4
  }

  return null
}

/**
 * Transform pool to PoolStats with strict typing based on protocol version
 * Supports both GraphQL resolver data and LocalPoolData from localPools.json
 */
function transformPoolToPoolStats(pool: PoolDataInputRawObjectWrapper<V2Pair | V3Pool | V4Pool> | LocalPoolData, chain: Chain): PoolStats | PoolStatsV2 | PoolStatsV3 | PoolStatsV4 | null {
  // Check if it's LocalPoolData (has chainId and direct protocolVersion)
  if ('chainId' in pool && typeof pool.chainId === 'number' && 'protocolVersion' in pool && typeof pool.protocolVersion === 'string') {
    return transformLocalPoolDataToPoolStats(pool as LocalPoolData, chain)
  }

  // Extract the actual pool data from wrapper objects using extractPoolFromWrapper
  const extractedPool = extractPoolFromWrapper(pool as PoolQueryResult | LocalPoolData | V2Pair | V3Pool | V4Pool)
  if (!extractedPool) {
    getLogger().warn('transformPoolToPoolStats: Failed to extract pool from wrapper', { pool, chain })
    return null
  }

  // Use type assertion to ensure poolData has all necessary fields
  const poolData = extractedPool as PoolDataInput & (V2Pair | V3Pool | V4Pool)

  // Extract totalLiquidity - handle both string and object formats
  const totalLiquidity = parseFloat(
    extractNumericValue((poolData as V2Pair | V3Pool | V4Pool).totalLiquidity) ||
    extractNumericValue((poolData as V2Pair | V3Pool | V4Pool).totalValueLockedUSD) ||
    extractNumericValue((poolData as V2Pair | V3Pool | V4Pool).reserveUSD) ||
    '0'
  )

  // Extract volume24h - return undefined if not available (frontend expects undefined to show '-')
  // Note: volumeUSD exists in PoolDataInput but not in V3Pool/V4Pool types
  // Use PoolDataInput type to access volumeUSD field
  const poolDataInput = poolData as PoolDataInput
  const volume24hStr = extractNumericValue(poolDataInput.volumeUSD) ||
    extractNumericValue(poolDataInput.volume24h) ||
    extractNumericValue(poolDataInput.cumulativeVolume) ||
    ''
  const volume24h = volume24hStr ? parseFloat(volume24hStr) : NaN
  const volume24hValid = (isNaN(volume24h) || !isFinite(volume24h) || volume24h === 0) ? undefined : volume24h
  const liquidityChange24hStr = extractNumericValue(poolDataInput.totalLiquidityPercentChange24h) || ''
  const liquidityChange24h = liquidityChange24hStr ? parseFloat(liquidityChange24hStr) : NaN
  const liquidityChange24hValid = isNaN(liquidityChange24h) || !isFinite(liquidityChange24h) ? undefined : liquidityChange24h

  // Extract volume30d - calculate from 24h volume if not available
  // Strategy: Use volumeUSD (24h) * 30 as an estimate for 30-day volume
  // This is a reasonable approximation when historical data is not available
  let volume30dValid: number | undefined = undefined

  // First, try to get volume30d directly from data
  const volume30dStr = extractNumericValue(poolDataInput.volume30d) || ''
  if (volume30dStr) {
    const volume30d = parseFloat(volume30dStr)
    if (!isNaN(volume30d) && isFinite(volume30d) && volume30d > 0) {
      volume30dValid = volume30d
    }
  }

  // If volume30d is not available, estimate from 24h volume
  if (volume30dValid === undefined && volume24hValid !== undefined && volume24hValid > 0) {
    // Estimate 30-day volume = 24h volume * 30
    // This assumes consistent daily volume, which is a reasonable approximation
    const estimated30dVolume = volume24hValid * 30
    // Only use estimate if it's reasonable (not NaN, finite, positive)
    if (isFinite(estimated30dVolume) && estimated30dVolume > 0) {
      volume30dValid = estimated30dVolume
    }
  }

  // Extract and sanitize addresses - support both standard addresses (42 chars) and V4 hashes (64 chars)
  const extractAddress = (addr: string | undefined | null, protocolVersion?: 'V2' | 'V3' | 'V4'): string | null => {
    if (!addr) {return null}
    // Remove chainId prefix if present (e.g., "1:0x..." -> "0x...")
    const cleanAddr = addr.includes(':') ? addr.split(':').pop() || addr : addr
    // Sanitize and validate address format (supports both V2/V3 42-char and V4 64-char addresses)
    const sanitized = AddressValidator.sanitizePool(cleanAddr, protocolVersion) || AddressValidator.sanitize(cleanAddr)
    return sanitized
  }

  // Determine protocol version for address validation
  const protocolVersion = (poolData.protocolVersion || (pool as unknown as V2Pair | V3Pool | V4Pool).protocolVersion || (poolData.poolId ? 'V4' : poolData.feeTier ? 'V3' : 'V2')) as 'V2' | 'V3' | 'V4'

  const poolIdRaw = poolData.id || poolData.address || poolData.poolId || ''
  const poolAddressRaw = poolData.address || poolData.poolId || poolData.id || ''
  const poolId = extractAddress(poolIdRaw, protocolVersion) || ''
  const poolAddress = extractAddress(poolAddressRaw, protocolVersion) || ''

  // Helper function to extract token data
  const extractTokenData = (token: PoolTokenData | undefined): BasePoolStats['token0'] => {
    if (!token) {return null}
    const tokenId = extractAddress(token.id || token.address)
    const tokenAddress = extractAddress(token.address || token.id)
    if (!tokenId || !tokenAddress) {
      return null
    }
    const originalLogoUrl = token.project?.logoUrl || token.project?.logo?.url || null
    const logoUrl = originalLogoUrl ? getProxiedImageUrl(originalLogoUrl) : null

    // ✅ 验证并规范化 decimals 字段（确保不是 NaN）
    let decimals: number | undefined = undefined
    if (token.decimals !== null && token.decimals !== undefined) {
      const decValue = typeof token.decimals === 'number'
        ? token.decimals
        : (typeof token.decimals === 'string' ? parseInt(token.decimals, 10) : undefined)
      // ✅ 严格验证：确保是有效的整数（0-255）
      if (decValue !== undefined && typeof decValue === 'number' && !isNaN(decValue) && isFinite(decValue) && decValue >= 0 && decValue <= 255) {
        decimals = Math.floor(decValue)
      }
    }

    return {
      id: tokenId,
      address: tokenAddress,
      symbol: token.symbol,
      name: token.name,
      decimals, // 现在保证是有效的整数或 undefined，不会是 NaN
      logoUrl,
    }
  }

  // Helper function to extract hook data (V4 only)
  const extractHookData = (hook: V4Pool['hook']): PoolStatsV4['hook'] => {
    if (!hook) {return null}
    // Hook addresses are standard Ethereum addresses (42 chars), not V4 pool hashes (64 chars)
    const hookId = extractAddress(hook.id || hook.address, 'V3') // Use V3 for standard address format
    const hookAddress = extractAddress(hook.address || hook.id, 'V3') // Use V3 for standard address format
    if (!hookId || !hookAddress) {
      return null
    }
    return {
      id: hookId,
      address: hookAddress,
    }
  }

  // Extract token data from GraphQL resolver data
  const token0 = extractTokenData(poolData.token0)
  const token1 = extractTokenData(poolData.token1)

  // Base pool stats (common fields)
  const baseStats: Omit<BasePoolStats, 'protocolVersion' | 'poolId' | 'feeTier' | 'hook' | 'token0' | 'token1' | 'boostedApr' | 'volume30Day' | 'volume1Day'> & { volume1Day?: { value: string } | undefined; volume30Day?: { value: string } | undefined } = {
    id: poolId || AddressValidator.normalize(chain, NATIVE_ADDRESS_FOR_TRADING_API) || '',
    chain,
    address: poolAddress || AddressValidator.normalize(chain, NATIVE_ADDRESS_FOR_TRADING_API) || '',
    totalLiquidity: {
      value: totalLiquidity.toString(),
    },
    totalLiquidityPercentChange24h: liquidityChange24hValid !== undefined ? {
      value: liquidityChange24hValid.toString(),
    } : undefined,
    volume1Day: volume24hValid !== undefined ? {
      value: volume24hValid.toString(),
    } : undefined,
    volume30Day: volume30dValid !== undefined ? {
      value: volume30dValid.toString(),
    } : undefined,
    txCount: poolData.txCount || 0,
  }

  // Ensure we have valid addresses
  if (!poolId || !poolAddress) {
    getLogger().warn('transformPoolToPoolStats: Invalid pool address', {
      poolIdRaw,
      poolAddressRaw,
      poolId,
      poolAddress,
      chain,
      protocolVersion,
    })
  }

  // ✅ 根据协议版本返回严格的类型
  if (protocolVersion === 'V2') {
    return {
      ...baseStats,
      protocolVersion: 'V2',
      token0,
      token1,
    } as PoolStatsV2
  }

  if (protocolVersion === 'V3') {
    // ✅ 验证并规范化 feeTier 字段（确保不是 NaN 或 null）
    // 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
    // Percent 构造函数需要整数（BigInt），不能是浮点数、NaN 或 null
    let feeTier: number | null = null
    if (poolData.feeTier !== null && poolData.feeTier !== undefined) {
      const feeTierValue = typeof poolData.feeTier === 'number'
        ? poolData.feeTier
        : (typeof poolData.feeTier === 'string' ? parseFloat(poolData.feeTier) : NaN)

      // ✅ 严格验证：确保是有效的数字（不是 NaN 或 Infinity）
      if (!isNaN(feeTierValue) && isFinite(feeTierValue) && feeTierValue >= 0) {
        // 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
        // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
        if (feeTierValue < 1) {
          const result = feeTierValue * 10000
          if (!isNaN(result) && isFinite(result)) {
            feeTier = Math.round(result)
          }
        } else {
          feeTier = Math.round(feeTierValue)
        }
      }
    }

    // ✅ 如果无法解析或无效，使用默认值而不是 null
    // 前端需要整数用于 BigInt 转换，null 会导致错误
    const finalFeeTier = feeTier !== null && !isNaN(feeTier) && isFinite(feeTier) ? feeTier : 3000 // 默认值 0.3%

    return {
      ...baseStats,
      protocolVersion: 'V3',
      feeTier: finalFeeTier,
      token0,
      token1,
    } as PoolStatsV3
  }

  // V4
  // ✅ 验证并规范化 feeTier 字段（确保不是 NaN 或 null）
  // 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
  // Percent 构造函数需要整数（BigInt），不能是浮点数、NaN 或 null
  let feeTier: number | null = null
  if (poolData.feeTier !== null && poolData.feeTier !== undefined) {
    const feeTierValue = typeof poolData.feeTier === 'number'
      ? poolData.feeTier
      : (typeof poolData.feeTier === 'string' ? parseFloat(poolData.feeTier) : NaN)

    // ✅ 严格验证：确保是有效的数字（不是 NaN 或 Infinity）
    if (!isNaN(feeTierValue) && isFinite(feeTierValue) && feeTierValue >= 0) {
      // 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
      // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
      if (feeTierValue < 1) {
        const result = feeTierValue * 10000
        if (!isNaN(result) && isFinite(result)) {
          feeTier = Math.round(result)
        }
      } else {
        feeTier = Math.round(feeTierValue)
      }
    }
  }


  // V4 poolId is a 64-character hash (0x + 62 hex), not a standard 42-character address
  const v4PoolId = poolData.poolId
    ? extractAddress(poolData.poolId, 'V4')  // Pass 'V4' to support 64-char addresses
    : (poolId || extractAddress(poolData.id || poolData.address, 'V4')) // Fallback with V4 protocol version

  if (!v4PoolId) {
    getLogger().warn('transformPoolToPoolStats: V4 pool missing poolId', {
      poolData: {
        id: poolData.id,
        address: poolData.address,
        poolId: poolData.poolId,
        protocolVersion,
      },
      chain,
      extractedPoolId: poolId,
      extractedAddress: poolAddress,
    })
    // Fallback: use address as poolId for V4 (but this should be a 64-char hash)
  }
  // Extract hook data - hook only exists in V4Pool, not in PoolDataInput
  // Access hook from the original poolData which may be V4Pool
  const v4Hook = extractHookData((poolData as unknown as V4Pool).hook)

  const v4Stats: PoolStatsV4 = {
    ...baseStats,
    protocolVersion: 'V4',
    poolId: v4PoolId || poolId, // V4 必须有 poolId (fallback to poolId if poolId is missing)
    feeTier,
    hook: v4Hook, // V4 必须有 hook (可以是 null)
    token0,
    token1,
  } as PoolStatsV4
  return v4Stats
}

/**
 * Fetch explore stats for a specific chain or all chains
 *
 * @param chainId - Chain ID string or 'ALL_NETWORKS' for aggregated data
 * @param config - Optional configuration override
 * @param options.skipCacheRead - When true, skip cache read but still write after compute (SWR background refresh).
 * @returns ExploreStatsResponse with pool and token statistics
 */
export async function getExploreStats(
  chainId?: string,
  config: ExploreStatsConfig = DEFAULT_EXPLORE_STATS_CONFIG,
  options?: { skipCacheRead?: boolean }
): Promise<ExploreStatsResponse | null> {
  try {
    const chainIdNorm = normalizeChainIdForRest(chainId)
    // Check cache first using unified cache utility (if caching is enabled)
    // Generate cache key with configuration parameters that affect the result
    const cacheKey = CacheKeys.exploreStats({
      chainId: chainIdNorm,
      defaultPoolLimit: config.defaultPoolLimit,
      defaultTokenLimit: config.defaultTokenLimit,
      sortPoolsByTvl: config.sortPoolsByTvl,
      sortTokensByVolume: config.sortTokensByVolume,
      includeTokenStats: config.includeTokenStats,
      includePoolStats: config.includePoolStats,
      filterSpamTokens: config.filterSpamTokens,
      includePriceHistory: isPriceHistoryEnabled(config),
      includeBoostedApr: isBoostedAprIncluded(config),
      exploreStatsDetailLevel: 'full',
    })
    if (config.enableCache && !options?.skipCacheRead) {
      const swr = getCachedStaleAware<ExploreStatsResponse>(cacheKey)
      if (swr?.data !== null && swr?.data !== undefined) {
        if (!swr.isStale) {
          if (config.enableDetailedLogging) {
            getLogger().debug('getExploreStats: Cache HIT', { chainId: chainIdNorm, cacheKey: CacheKeys.parse(cacheKey) })
          }
          return swr.data
        }
        if (config.staleWhileRevalidate) {
          scheduleExploreStatsStaleRevalidate(cacheKey, chainId, config)
          getLogger().info('getExploreStats: stale-while-revalidate (serving cached payload, refresh in background)', {
            chainId: chainIdNorm,
            cacheKey: CacheKeys.parse(cacheKey),
          })
          return swr.data
        }
      } else if (swr && (swr.data === null || swr.data === undefined)) {
        getLogger().warn('getExploreStats: Cached null value detected (unexpected)', {
          chainId: chainIdNorm,
          cacheKey: CacheKeys.parse(cacheKey),
        })
      }

      // No in-memory entry: try Redis (GRAPHQL cache mirror) so a new instance can serve ALL_NETWORKS without cold compute
      if (swr === null && isRedisCachePrimaryEnabled()) {
        const ttlMs = getExploreStatsTTLMs(chainIdNorm)
        const fromRedis = await getCachedPreferRedis<ExploreStatsResponse>(cacheKey, ttlMs)
        if (fromRedis != null) {
          getLogger().info('getExploreStats: Redis HIT (shared cache → memory)', { chainId: chainIdNorm })
          if (config.enableDetailedLogging) {
            getLogger().debug('getExploreStats: Redis key', { cacheKey: CacheKeys.parse(cacheKey) })
          }
          return fromRedis
        }
      }
    }

    const isAllNetworks = isAllNetworksRequest(chainIdNorm)
    // ✅ 统一传 chainId（含 'ALL_NETWORKS'）给 localDataService，由 localDataService 返回全量或单链数据；未传时视为全部网络
    const effectiveChainId = chainIdNorm
    const localPools = getLocalPoolsByChainId(effectiveChainId) as LocalPoolData[]

    getLogger().info('getExploreStats: Fetching stats from local data', {
      chainId: chainIdNorm,
      isAllNetworks,
      totalPools: localPools.length,
    })

    const logExplorePhases =
      isAllNetworks ||
      config.enableDetailedLogging ||
      process.env.EXPLORE_STATS_LOG_COMPUTE_PHASES === '1' ||
      process.env.EXPLORE_STATS_LOG_COMPUTE_PHASES?.toLowerCase() === 'true'
    const exploreStatsPerfT0 = performance.now()
    const logExplorePhase = (phase: string, extra?: Record<string, unknown>) => {
      if (!logExplorePhases) {
        return
      }
      getLogger().info('getExploreStats: compute phase', {
        chainId: chainIdNorm,
        phase,
        elapsedMs: Math.round(performance.now() - exploreStatsPerfT0),
        ...extra,
      })
    }

    const poolLimit = Math.min(config.defaultPoolLimit, config.maxPoolLimit)

    let poolsV2: PoolStatsV2[]
    let poolsV3: PoolStatsV3[]
    let poolsV4: PoolStatsV4[]

    if (isAllNetworks) {
      type RankedLocal = { localPool: LocalPoolData; chain: Chain; score: number }
      const rankedV2: RankedLocal[] = []
      const rankedV3: RankedLocal[] = []
      const rankedV4: RankedLocal[] = []
      for (const localPool of localPools) {
        if (!localPool.protocolVersion || !['V2', 'V3', 'V4'].includes(localPool.protocolVersion as string)) {
          continue
        }
        const chain: Chain | null =
          (localPool.chain as Chain) ??
          (localPool.chainId != null ? getChainFromChainId(Number(localPool.chainId)) : null)
        if (!chain) {
          continue
        }
        const lp = localPool as LocalPoolData
        const score = extractExploreLocalPoolRankScore(lp, config.sortPoolsByTvl)
        const pv = localPool.protocolVersion as string
        const row: RankedLocal = { localPool: lp, chain, score }
        if (pv === 'V2') {
          rankedV2.push(row)
        } else if (pv === 'V3') {
          rankedV3.push(row)
        } else if (pv === 'V4') {
          rankedV4.push(row)
        }
      }
      const byScore = (a: RankedLocal, b: RankedLocal) => b.score - a.score
      rankedV2.sort(byScore)
      rankedV3.sort(byScore)
      rankedV4.sort(byScore)

      poolsV2 = []
      poolsV3 = []
      poolsV4 = []
      for (const { localPool, chain } of rankedV2.slice(0, poolLimit)) {
        const poolStat = transformPoolToPoolStats(localPool, chain)
        if (poolStat && 'protocolVersion' in poolStat && poolStat.protocolVersion === 'V2') {
          poolsV2.push(poolStat as PoolStatsV2)
        }
      }
      for (const { localPool, chain } of rankedV3.slice(0, poolLimit)) {
        const poolStat = transformPoolToPoolStats(localPool, chain)
        if (poolStat && 'protocolVersion' in poolStat && poolStat.protocolVersion === 'V3') {
          poolsV3.push(poolStat as PoolStatsV3)
        }
      }
      for (const { localPool, chain } of rankedV4.slice(0, poolLimit)) {
        const poolStat = transformPoolToPoolStats(localPool, chain)
        if (poolStat && 'protocolVersion' in poolStat && poolStat.protocolVersion === 'V4') {
          poolsV4.push(poolStat as PoolStatsV4)
        }
      }
    } else {
      type RankedLocal = { localPool: LocalPoolData; chain: Chain; score: number }
      const rankedV2: RankedLocal[] = []
      const rankedV3: RankedLocal[] = []
      const rankedV4: RankedLocal[] = []

      for (const localPool of localPools) {
        if (!localPool.protocolVersion || !['V2', 'V3', 'V4'].includes(localPool.protocolVersion as string)) {
          continue
        }
        const chain: Chain | null =
          (localPool.chain as Chain) ??
          (localPool.chainId != null ? getChainFromChainId(Number(localPool.chainId)) : null)
        if (!chain) {
          continue
        }
        const lp = localPool as LocalPoolData
        const score = extractExploreLocalPoolRankScore(lp, config.sortPoolsByTvl)
        const pv = localPool.protocolVersion as string
        const row: RankedLocal = { localPool: lp, chain, score }
        if (pv === 'V2') {
          rankedV2.push(row)
        } else if (pv === 'V3') {
          rankedV3.push(row)
        } else if (pv === 'V4') {
          rankedV4.push(row)
        }
      }
      const byScore = (a: RankedLocal, b: RankedLocal) => b.score - a.score
      rankedV2.sort(byScore)
      rankedV3.sort(byScore)
      rankedV4.sort(byScore)

      poolsV2 = []
      poolsV3 = []
      poolsV4 = []
      for (const { localPool, chain } of rankedV2.slice(0, poolLimit)) {
        const poolStat = transformPoolToPoolStats(localPool, chain)
        if (poolStat && 'protocolVersion' in poolStat && poolStat.protocolVersion === 'V2') {
          poolsV2.push(poolStat as PoolStatsV2)
        }
      }
      for (const { localPool, chain } of rankedV3.slice(0, poolLimit)) {
        const poolStat = transformPoolToPoolStats(localPool, chain)
        if (poolStat && 'protocolVersion' in poolStat && poolStat.protocolVersion === 'V3') {
          poolsV3.push(poolStat as PoolStatsV3)
        }
      }
      for (const { localPool, chain } of rankedV4.slice(0, poolLimit)) {
        const poolStat = transformPoolToPoolStats(localPool, chain)
        if (poolStat && 'protocolVersion' in poolStat && poolStat.protocolVersion === 'V4') {
          poolsV4.push(poolStat as PoolStatsV4)
        }
      }
    }

    let topV2Pools = poolsV2
    let topV3Pools = poolsV3
    let topV4Pools = poolsV4

    // Rebuild allPools with top pools only, then sort
    let topAllPools = [...topV2Pools, ...topV3Pools, ...topV4Pools] as PoolStats[]
    topAllPools.sort((a: PoolStats, b: PoolStats) => {
      const tvlA = parseFloat((a as PoolStatsV2 | PoolStatsV3 | PoolStatsV4).totalLiquidity?.value || '0')
      const tvlB = parseFloat((b as PoolStatsV2 | PoolStatsV3 | PoolStatsV4).totalLiquidity?.value || '0')
      return tvlB - tvlA
    })
    logExplorePhase('pools_ranked', {
      topPools: topAllPools.length,
      v2: topV2Pools.length,
      v3: topV3Pools.length,
      v4: topV4Pools.length,
    })
    // Batch fetch token project data (logoUrl) for all tokens in pools
    // Performance optimization: Collect tokens while processing pools to enable parallel prefetching
    const tokenContracts = new Set<string>()
    const tokenToPools = new Map<string, { pool: PoolStatsV2 | PoolStatsV3 | PoolStatsV4; tokenIndex: 'token0' | 'token1' }[]>()

    for (const pool of topAllPools as PoolStatsV2[] | PoolStatsV3[] | PoolStatsV4[]) {
      if ('token0' in pool && pool.token0 && 'address' in pool.token0 && pool.token0.address !== undefined) {
        const key = `${(pool as PoolStatsV2 | PoolStatsV3 | PoolStatsV4).chain}:${pool.token0.address.toLowerCase()}`
        tokenContracts.add(key)
        if (!tokenToPools.has(key)) {
          tokenToPools.set(key, [])
        }
        tokenToPools.get(key)!.push({ pool: pool as PoolStatsV2 | PoolStatsV3 | PoolStatsV4, tokenIndex: 'token0' })
      }
      if ('token1' in pool && pool.token1 && 'address' in pool.token1 && pool.token1.address !== undefined) {
        const key = `${(pool as PoolStatsV2 | PoolStatsV3 | PoolStatsV4).chain}:${pool.token1.address.toLowerCase()}`
        tokenContracts.add(key)
        if (!tokenToPools.has(key)) {
          tokenToPools.set(key, [])
        }
        tokenToPools.get(key)!.push({ pool: pool as PoolStatsV2 | PoolStatsV3 | PoolStatsV4, tokenIndex: 'token1' })
      }
    }

    // Performance optimization: Fetch token stats and prepare token list for project data
    // This allows us to merge the two getMultipleTokenProjectData calls into one
    let tokenStats: LocalTokenData[] = []
    let projectDataMap = new Map<string, TokenProjectData | null>() // Initialize empty map, will be populated below

    try {
      // ✅ 统一传 chainId（含 'ALL_NETWORKS'）给 localDataService；未传时视为全部网络
      const effectiveChainIdForTokens = chainIdNorm
      let filteredTokens = getLocalTokensByChainId(effectiveChainIdForTokens) as LocalTokenData[]
      const localTokensCount = filteredTokens.length

      // ✅ 过滤无效 tokens：与 exploreStatsTokenFilter.tokenPassesExploreActivityFilter 一致
      filteredTokens = filteredTokens.filter(tokenPassesExploreActivityFilter)

      // ✅ 改进 2: 排序逻辑（主要：volume，次要：TVL，最终：symbol）
      filteredTokens.sort((a: LocalTokenData, b: LocalTokenData) => {
        const volumeA = getTokenVolumeForExplore(a)
        const volumeB = getTokenVolumeForExplore(b)

        // 主要排序：按 volume 降序
        if (volumeB !== volumeA) {
          return volumeB - volumeA
        }

        // 次要排序：按 TVL 降序（如果 volume 相同）
        const tvlA = getTokenTVLForExplore(a)
        const tvlB = getTokenTVLForExplore(b)
        if (tvlB !== tvlA) {
          return tvlB - tvlA
        }

        // 最终排序：按 symbol 字母顺序（确保稳定性）
        const symbolA = (a.symbol || '').toLowerCase()
        const symbolB = (b.symbol || '').toLowerCase()
        return symbolA.localeCompare(symbolB)
      })

      // Filter spam tokens if configured
      if (config.filterSpamTokens) {
        filteredTokens = filteredTokens.filter((token: LocalTokenData) => {
          const isSpam = token.project?.isSpam === true || token.project?.safetyLevel === 'BLOCKED'
          return !isSpam
        })
      }

      const tokenLimit = Math.min(config.defaultTokenLimit, config.maxTokenLimit)
      const topTokens = filteredTokens.slice(0, tokenLimit)

          // Transform tokens to TokenStats format
          // TokenStats requires: chain, address, symbol, name, decimals, price, volume1Day, etc.
          const tokenContractList = topTokens
            .map((token: LocalTokenData) => {
              const address = token.id?.includes(':') ? token.id.split(':')[1] : token.address || token.id

              // Convert token.chain to Chain type if it's a string
              let tokenChain: Chain | null = null
              if (token.chain) {
                if (typeof token.chain === 'string') {
                  tokenChain = chainIdToChain(token.chain) ?? parseValidChain(token.chain)
                  if (!tokenChain) {
                    return null
                  }
                } else {
                  tokenChain = token.chain as Chain
                }
              }

              if (!tokenChain || !address) {
                return null
              }

              // Filter out mismatched chain+address (e.g. Solana with 0x address)
              if (!AddressValidator.isValid(address, tokenChain)) {
                return null
              }

              return {
                chain: tokenChain,
                address: address || '',
              }
            })
            .filter((t): t is { chain: Chain; address: string } => t !== null)

      // Batch fetch token project data for logoUrl
      // Merge with pool tokens for unified fetching (performance optimization)
      const allTokensForProjectData: Array<{ chain: Chain; address: string }> = []

      // Tokens from pools
      for (const key of tokenContracts) {
        const [chainStr, address] = key.split(':')
        const chain = chainIdToChain(chainStr) ?? parseValidChain(chainStr)
        if (chain) {
          allTokensForProjectData.push({
            chain,
            address,
          })
        }
      }

      // Tokens from token stats
      for (const token of tokenContractList) {
        if (token.address && token.chain) {
          // Ensure chain is properly typed
          let chain: Chain | null = null
          if (typeof token.chain === 'string') {
            chain = chainIdToChain(token.chain) ?? parseValidChain(token.chain)
            if (!chain) {
              continue
            }
          } else {
            chain = token.chain as Chain
          }
          if (chain) {
            allTokensForProjectData.push({
              chain,
              address: token.address,
            })
          }
        }
      }

      // Remove duplicates by creating a Map
      const uniqueTokensMap = new Map<string, { chain: Chain; address: string }>()
      for (const token of allTokensForProjectData) {
        if (token.address && token.chain) {
          const key = `${token.chain}:${token.address.toLowerCase()}`
          if (!uniqueTokensMap.has(key)) {
            uniqueTokensMap.set(key, token)
          }
        }
      }

      // Batch fetch token project data for all tokens (pools + token stats) in one call
      // Performance optimization: Single batch call instead of two separate calls
      projectDataMap = await getMultipleTokenProjectData(
        Array.from(uniqueTokensMap.values())
      )
      logExplorePhase('token_project_batch', { uniqueTokens: uniqueTokensMap.size })

      // Fetch price history for all tokens in parallel (if enabled)
      // This is done before mapping to avoid blocking the main transformation
      const priceHistoryPromises = new Map<string, Promise<{
        priceHistoryHour: PriceHistory | null
        priceHistoryDay: PriceHistory | null
        priceHistoryWeek: PriceHistory | null
        priceHistoryMonth: PriceHistory | null
        priceHistoryYear: PriceHistory | null
      }>>()

      if (isPriceHistoryEnabled(config)) {
        const fetchFullPriceHistorySeries = isPriceHistoryGraphQLFallbackEnabled(config)
        for (const token of topTokens) {
          const address = token.id?.includes(':') ? token.id.split(':')[1] : token.address || token.id || ''
          const tokenChain = (token.chain as Chain) || chainIdToChain(chainIdNorm)
          if (!address || !tokenChain) {
            continue
          }
          const key = `${tokenChain}:${address.toLowerCase()}`

          priceHistoryPromises.set(key, (async () => {
            const fetchForDuration = (duration: HistoryDuration) =>
              fetchPriceHistoryForToken(tokenChain, address, duration, config)
            if (fetchFullPriceHistorySeries) {
              const [hour, day, week, month, year] = await Promise.all([
                fetchForDuration(HistoryDurationType.Hour as HistoryDuration),
                fetchForDuration(HistoryDurationType.Day as HistoryDuration),
                fetchForDuration(HistoryDurationType.Week as HistoryDuration),
                fetchForDuration(HistoryDurationType.Month as HistoryDuration),
                fetchForDuration(HistoryDurationType.Year as HistoryDuration),
              ])
              return {
                priceHistoryHour: hour,
                priceHistoryDay: day,
                priceHistoryWeek: week,
                priceHistoryMonth: month,
                priceHistoryYear: year,
              }
            }
            const day = await fetchForDuration(HistoryDurationType.Day as HistoryDuration)
            return {
              priceHistoryHour: null,
              priceHistoryDay: day,
              priceHistoryWeek: null,
              priceHistoryMonth: null,
              priceHistoryYear: null,
            }
          })())
        }
      }

      // Wait for all price history promises to resolve
      const priceHistoryMap = new Map<string, {
        priceHistoryHour: PriceHistory | null
        priceHistoryDay: PriceHistory | null
        priceHistoryWeek: PriceHistory | null
        priceHistoryMonth: PriceHistory | null
        priceHistoryYear: PriceHistory | null
      }>()

      if (isPriceHistoryEnabled(config) && priceHistoryPromises.size > 0) {
        const entries = Array.from(priceHistoryPromises.entries())
        const batchSize = Math.max(1, EXPLORE_STATS_PRICE_HISTORY_TOKEN_BATCH_SIZE)
        for (let offset = 0; offset < entries.length; offset += batchSize) {
          const chunk = entries.slice(offset, offset + batchSize)
          const results = await Promise.allSettled(
            chunk.map(async ([key, promise]) => {
              const data = await promise
              return [key, data] as const
            })
          )
          for (const result of results) {
            if (result.status === 'fulfilled') {
              const [key, data] = result.value
              priceHistoryMap.set(key, data)
            }
          }
        }
      }
      logExplorePhase('price_history_batches', { tokensWithHistory: priceHistoryPromises.size })

      tokenStats = topTokens
        .map((token: LocalTokenData): LocalTokenData | null => {
        const address = token.id?.includes(':') ? token.id.split(':')[1] : token.address || token.id || ''
        const tokenChain = (token.chain as Chain) || chainIdToChain(chainIdNorm)
        if (!address || !tokenChain) {
          return null
        }
        const key = `${tokenChain}:${address.toLowerCase()}`
        const projectData = projectDataMap.get(key)
        // Logo: projectData (tokenProjectService) > token.project (local) > token.logoURI (localTokens.json) > getLocalToken fallback
        let rawLogoUrl: string | null =
          projectData?.logo?.url ??
          token.project?.logoUrl ??
          token.project?.logo?.url ??
          (token.project as { logoURI?: string } | undefined)?.logoURI ??
          (token as { logoURI?: string }).logoURI ??
          null
        if (!rawLogoUrl) {
          const localToken = getLocalTokenForLookup(tokenChain, address)
          rawLogoUrl = (localToken?.project as { logoURI?: string } | undefined)?.logoURI ?? (localToken as { logoURI?: string } | null)?.logoURI ?? null
        }
        const proxiedLogoUrl = rawLogoUrl ? getProxiedImageUrl(rawLogoUrl) : null

        // Get price history data (if enabled)
        const priceHistory = priceHistoryMap.get(key) || {
          priceHistoryHour: null,
          priceHistoryDay: null,
          priceHistoryWeek: null,
          priceHistoryMonth: null,
          priceHistoryYear: null,
        }

        // Extract volume and price data from token.market or token
        // Use improved extractNumericValue that returns empty string for missing data
        const volume24HStr = extractNumericValue(
          (token.market?.volume24H && typeof token.market.volume24H === 'object' && 'value' in token.market.volume24H
              ? token.market.volume24H
            : (token.market?.volume24H ?? null)) ||
          (token.market?.volume && typeof token.market.volume === 'object' && 'value' in token.market.volume
              ? token.market.volume
            : (token.market?.volume ?? null)) ||
          (token.market?.volumeUSD ?? null) ||
          (token.volumeUSD ?? null) ||
          null
        )
        const volume24H = volume24HStr ? parseFloat(volume24HStr) : 0
        const volume24HValid = isNaN(volume24H) || !isFinite(volume24H) ? 0 : volume24H

        const volumeFromMarketPeriod = (
          field: 'volume1Hour' | 'volume1Week' | 'volume1Month' | 'volume1Year',
        ): number => {
          const amt = token.market?.[field]
          const str = extractNumericValue(
            amt && typeof amt === 'object' && 'value' in amt ? amt : (amt ?? null),
          )
          const n = str ? parseFloat(str) : NaN
          return Number.isFinite(n) && n > 0 ? n : NaN
        }

        const m1h = volumeFromMarketPeriod('volume1Hour')
        const m1w = volumeFromMarketPeriod('volume1Week')
        const m1mo = volumeFromMarketPeriod('volume1Month')
        const m1y = volumeFromMarketPeriod('volume1Year')
        const volume1HourResolved = Number.isFinite(m1h) ? m1h : volume24HValid > 0 ? volume24HValid / 24 : 0
        const volume1WeekResolved = Number.isFinite(m1w) ? m1w : volume24HValid > 0 ? volume24HValid * 7 : 0
        const volume1MonthResolved = Number.isFinite(m1mo) ? m1mo : volume24HValid > 0 ? volume24HValid * 30 : 0
        const volume1YearResolved = Number.isFinite(m1y) ? m1y : volume24HValid > 0 ? volume24HValid * 365 : 0

        const priceStr = extractNumericValue(
          (token.market?.price && typeof token.market.price === 'object' && 'value' in token.market.price
              ? token.market.price
            : (token.market?.price ?? null)) ||
          (token.market?.priceUSD ?? null) ||
          (token.price && typeof token.price === 'object' && 'value' in token.price
              ? token.price
            : (token.price ?? null)) ||
          (token.priceUSD ?? null) ||
          null
        )
        const price = priceStr ? parseFloat(priceStr) : 0
        const priceValid = isNaN(price) || !isFinite(price) || price <= 0 ? 0 : price

        const tvlStr = extractNumericValue(
          (token.market?.totalValueLocked && typeof token.market.totalValueLocked === 'object' && 'value' in token.market.totalValueLocked
              ? token.market.totalValueLocked
            : (token.market?.totalValueLocked ?? null)) ||
          (token.market?.tvl && typeof token.market.tvl === 'object' && 'value' in token.market.tvl
              ? token.market.tvl
            : (token.market?.tvl ?? null)) ||
          (token.totalValueLocked && typeof token.totalValueLocked === 'object' && 'value' in token.totalValueLocked
              ? token.totalValueLocked
            : (token.totalValueLocked ?? null)) ||
          (token.totalValueLockedUSD ?? null) ||
          null
          )
        const tvl = toFiniteNonNegativeOrDefault(tvlStr, 0)
        const priceChange1DayStr = extractNumericValue(
          (token.market?.pricePercentChange24H && typeof token.market.pricePercentChange24H === 'object' && 'value' in token.market.pricePercentChange24H
              ? token.market.pricePercentChange24H
            : (token.market?.pricePercentChange24H ?? null)) ||
          (token.market?.pricePercentChange && typeof token.market.pricePercentChange === 'object' && 'value' in token.market.pricePercentChange
              ? token.market.pricePercentChange
            : (token.market?.pricePercentChange ?? null)) ||
          (token.pricePercentChange24H ?? null) ||
          null
          )
        const priceChange1Day = priceChange1DayStr ? parseFloat(priceChange1DayStr) : 0
        const priceChange1DayValid = isNaN(priceChange1Day) || !isFinite(priceChange1Day) ? 0 : priceChange1Day

        const priceChange1HourStr = extractNumericValue(
          (token.market?.pricePercentChange1Hour &&
          typeof token.market.pricePercentChange1Hour === 'object' &&
          'value' in token.market.pricePercentChange1Hour
            ? token.market.pricePercentChange1Hour
            : (token.market?.pricePercentChange1Hour ?? null)) ||
            (token.pricePercentChange1Hour &&
            typeof token.pricePercentChange1Hour === 'object' &&
            'value' in token.pricePercentChange1Hour
              ? token.pricePercentChange1Hour
              : (token.pricePercentChange1Hour ?? null)) ||
            (token.priceChange1h != null ? token.priceChange1h : null) ||
            null
        )
        const priceChange1Hour = priceChange1HourStr ? parseFloat(priceChange1HourStr) : 0
        const priceChange1HourValid =
          isNaN(priceChange1Hour) || !isFinite(priceChange1Hour) ? 0 : priceChange1Hour

        // ✅ 验证并规范化 decimals 字段（确保不是 NaN）
        // 前端可能会将 decimals 转换为 BigInt，所以必须是有效的整数
        let decimals: number = 18 // 默认值
        if (token.decimals !== null && token.decimals !== undefined) {
          const decValue = typeof token.decimals === 'number'
            ? token.decimals
            : (typeof token.decimals === 'string' ? parseInt(token.decimals, 10) : 18)
          // ✅ 严格验证：确保是有效的整数（0-255）
          if (typeof decValue === 'number' && !isNaN(decValue) && isFinite(decValue) && decValue >= 0 && decValue <= 255) {
            decimals = Math.floor(decValue)
          }
        }

        return {
          chain: tokenChain,
          address,
          symbol: token.symbol || '',
          name: token.name || '',
          decimals, // 现在保证是有效的整数，不会是 NaN
          price: {
            value: priceValid,
            currency: 'USD',
          },
          volume1Day: {
            value: volume24HValid,
            currency: 'USD',
          },
          volume1Hour: isMultiPeriodVolumeIncluded(config) ? {
            value: volume1HourResolved,
            currency: 'USD',
          } : undefined,
          volume1Week: isMultiPeriodVolumeIncluded(config) ? {
            value: volume1WeekResolved,
            currency: 'USD',
          } : undefined,
          volume1Month: isMultiPeriodVolumeIncluded(config) ? {
            value: volume1MonthResolved,
            currency: 'USD',
          } : undefined,
          volume1Year: isMultiPeriodVolumeIncluded(config) ? {
            value: volume1YearResolved,
            currency: 'USD',
          } : undefined,
          pricePercentChange1Hour: {
            value: priceChange1HourValid,
          },
          pricePercentChange1Day: {
            value: priceChange1DayValid,
          },
          fullyDilutedValuation: {
            value: toFiniteNonNegativeOrDefault(
              extractNumericValue(
                ((token.market?.fullyDilutedValuation && typeof token.market.fullyDilutedValuation === 'object' && 'value' in token.market.fullyDilutedValuation
                  ? token.market.fullyDilutedValuation
                  : (token.market?.fullyDilutedValuation ?? null)) ||
                (token.fullyDilutedValuation && typeof token.fullyDilutedValuation === 'object' && 'value' in token.fullyDilutedValuation
                  ? token.fullyDilutedValuation
                  : (token.fullyDilutedValuation ?? null))) ??
                null
              ),
              0
            ),
            currency: 'USD',
          },
          totalValueLocked: {
            value: tvl,
            currency: 'USD',
          },
          logoUrl: proxiedLogoUrl || null,
          project: projectData ? {
            id: projectData.id,
            name: projectData.name || null,
            logoUrl: projectData.logo?.url || proxiedLogoUrl || null,
            logo: projectData.logo || (proxiedLogoUrl ? { id: `${address}-logo`, url: proxiedLogoUrl } : null),
            description: projectData.description || null,
            homepageUrl: projectData.homepageUrl || null,
            twitterName: projectData.twitterName || null,
            isSpam: projectData.isSpam || false,
            safetyLevel: (projectData.safetyLevel as SafetyLevel | null | undefined) || undefined,
            spamCode: projectData.spamCode || null,
            tokens: projectData.tokens ? (projectData.tokens.map(token => ({
              ...token,
              chain: token.chain as Chain | undefined
            })) as PoolTokenData[]) : undefined,
          } : null,
          // Price history fields (frontend expects these for charts)
          priceHistoryHour: priceHistory.priceHistoryHour,
          priceHistoryDay: priceHistory.priceHistoryDay,
          priceHistoryWeek: priceHistory.priceHistoryWeek,
          priceHistoryMonth: priceHistory.priceHistoryMonth,
          priceHistoryYear: priceHistory.priceHistoryYear,
        }
      })
        .filter((token): token is LocalTokenData => token !== null) as LocalTokenData[]

      getLogger().debug('getExploreStats: Token stats fetched successfully from localDataService', {
        chainId: chainIdNorm,
        totalTokens: tokenStats.length,
        filteredFrom: localTokensCount,
      })
      logExplorePhase('token_stats_mapped', { tokenStats: tokenStats.length })
    } catch (error) {
      getLogger().warn('getExploreStats: Failed to fetch token stats from localDataService', {
        chainId: chainIdNorm,
        error: error instanceof Error ? error.message : String(error),
      })
      // Continue with empty tokenStats array if fetch fails
    }

    // Update pools with logoUrl from project data (proxied for CORS)
    // This uses the same projectDataMap fetched above (performance optimization)
    if (tokenContracts.size > 0) {
      try {
        for (const [key, pools] of tokenToPools.entries()) {
          const projectData = projectDataMap.get(key)
          const originalLogoUrl = projectData?.logo?.url || null

          // Proxy the logo URL to avoid CORS issues
          const logoUrl = originalLogoUrl ? getProxiedImageUrl(originalLogoUrl) : null

          if (logoUrl) {
            for (const { pool, tokenIndex } of pools) {
              if (pool[tokenIndex]) {
                pool[tokenIndex]!.logoUrl = logoUrl
              }
            }
          }
        }

        getLogger().debug('getExploreStats: Token project data fetched and applied to pools', {
          chainId: chainIdNorm,
          totalTokens: tokenContracts.size,
          tokensWithLogo: Array.from(tokenToPools.entries()).filter(([key]) => {
            const projectData = projectDataMap.get(key)
            return !!projectData?.logo?.url
          }).length,
        })
      } catch (error) {
        // If logo URL update fails, continue without logoUrl (non-critical)
        getLogger().warn('getExploreStats: Failed to update pools with logoUrl', {
          chainId: chainIdNorm,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    getLogger().info('getExploreStats: Stats fetched successfully', {
      chainId: chainIdNorm,
      totalPools: topAllPools.length,
      v2Pools: poolsV2.length,
      v3Pools: poolsV3.length,
      v4Pools: poolsV4.length,
      totalTokens: tokenStats.length,
      samplePool: (() => {
        const firstPool = topAllPools[0]
        if (!firstPool) {return null}

        // Extract actual pool data from wrapper objects
        let actualPool: PoolStatsV2 | PoolStatsV3 | PoolStatsV4 | null = null
        if ('pair' in firstPool && firstPool.pair) {
          // This shouldn't happen after transformation, but handle it safely
          return null
        } else if ('pool' in firstPool && firstPool.pool) {
          // This shouldn't happen after transformation, but handle it safely
          return null
        } else {
          actualPool = firstPool as PoolStatsV2 | PoolStatsV3 | PoolStatsV4
        }

        if (!actualPool) {return null}

        return {
          id: actualPool.id,
          chain: actualPool.chain,
          protocolVersion: actualPool.protocolVersion,
          hasToken0: !!actualPool.token0,
          hasToken1: !!actualPool.token1,
        }
      })(),
      sampleToken: (() => {
        const firstToken = tokenStats[0]
        if (!firstToken || typeof firstToken !== 'object' || !('chain' in firstToken)) {
          return null
        }
        const token = firstToken as LocalTokenData
        // ✅ 验证并规范化 decimals 字段（确保不是 NaN）
        let decimals: number | undefined = undefined
        if (token.decimals !== null && token.decimals !== undefined) {
          const decValue = typeof token.decimals === 'number'
            ? token.decimals
            : (typeof token.decimals === 'string' ? parseInt(token.decimals, 10) : undefined)
          // ✅ 严格验证：确保是有效的整数（0-255）
          if (decValue !== undefined && typeof decValue === 'number' && !isNaN(decValue) && isFinite(decValue) && decValue >= 0 && decValue <= 255) {
            decimals = Math.floor(decValue)
          }
        }
        return {
          chain: token.chain,
          address: token.address || '',
          symbol: token.symbol || '',
          decimals, // 现在保证是有效的整数或 undefined，不会是 NaN
          hasPrice: !!token.price,
        }
      })(),
    })

    // Fetch boosted APR (Reward APR) for pools if enabled (may be slower; requires rewards per pool)
    if (isBoostedAprIncluded(config) && config.includePoolStats) {
      try {
        const rewardsModule = await import('./getRewardsService.js')
        const getRewardsDataByPool = (rewardsModule).getRewardsDataByPool
        const { getChainId } = await import('../graphql/client.js')

        const fetchRewardsForPool = async (pool: PoolStats) => {
          const poolChain = pool.chain
          const chainId = getChainId(poolChain)
          if (!chainId) {return { pool, boostedApr: null }}

          const poolId = 'poolId' in pool && pool.poolId ? pool.poolId : pool.address

          try {
            const rewardsData = getRewardsDataByPool ? await getRewardsDataByPool(chainId, poolId) : null
            const boostedApr = rewardsData?.boostedApr
            return { pool, boostedApr: typeof boostedApr === 'number' && boostedApr > 0 ? boostedApr : null }
          } catch (error) {
            if (config.enableDetailedLogging) {
              getLogger().debug('getExploreStats: Failed to fetch rewards for pool', {
                chain: poolChain,
                poolId,
                error: error instanceof Error ? error.message : String(error),
              })
            }
            return { pool, boostedApr: null }
          }
        }

        const rewardsBatchSize = Math.max(1, EXPLORE_STATS_REWARDS_BATCH_SIZE)
        const rewardsResults: PromiseSettledResult<{ pool: PoolStats; boostedApr: number | null }>[] = []
        for (let i = 0; i < topAllPools.length; i += rewardsBatchSize) {
          const chunk = topAllPools.slice(i, i + rewardsBatchSize)
          const batch = await Promise.allSettled(chunk.map((pool) => fetchRewardsForPool(pool)))
          rewardsResults.push(...batch)
        }

        // Update pools with boostedApr
        const boostedAprMap = new Map<string, number | null>()
        rewardsResults.forEach((result) => {
          if (result.status === 'fulfilled') {
            const { pool, boostedApr } = result.value
            const poolKey = `${pool.chain}:${('poolId' in pool && pool.poolId) ? pool.poolId : pool.address}`
            boostedAprMap.set(poolKey, boostedApr)
          }
        })

        topV2Pools.forEach((pool, index) => {
          const poolKey = `${pool.chain}:${pool.address}`
          const boostedApr = boostedAprMap.get(poolKey)
          if (boostedApr !== undefined) {
            (topV2Pools[index] as PoolStatsV2 & { boostedApr?: number | null }).boostedApr = boostedApr
          }
        })

        topV3Pools.forEach((pool, index) => {
          const poolKey = `${pool.chain}:${pool.address}`
          const boostedApr = boostedAprMap.get(poolKey)
          if (boostedApr !== undefined) {
            (topV3Pools[index] as PoolStatsV3 & { boostedApr?: number | null }).boostedApr = boostedApr
          }
        })

        topV4Pools.forEach((pool, index) => {
          const poolKey = `${pool.chain}:${pool.poolId}`
          const boostedApr = boostedAprMap.get(poolKey)
          if (boostedApr !== undefined) {
            (topV4Pools[index] as PoolStatsV4 & { boostedApr?: number | null }).boostedApr = boostedApr
          }
        })

        // Update topAllPools
        topAllPools.forEach((pool, index) => {
          const poolKey = `${pool.chain}:${('poolId' in pool && pool.poolId) ? pool.poolId : pool.address}`
          const boostedApr = boostedAprMap.get(poolKey)
          if (boostedApr !== undefined) {
            (topAllPools[index] as PoolStats & { boostedApr?: number | null }).boostedApr = boostedApr
          }
        })

        if (config.enableDetailedLogging) {
          getLogger().debug('getExploreStats: Fetched boosted APR for pools', {
            totalPools: topAllPools.length,
            rewardsFetched: boostedAprMap.size,
          })
        }
      } catch (error) {
        getLogger().warn('getExploreStats: Failed to fetch boosted APR', {
          error: error instanceof Error ? error.message : String(error),
        })
        // Continue without boosted APR
      }
    }
    logExplorePhase('post_boosted_apr_branch', {
      boostedAprEnabled: isBoostedAprIncluded(config) && config.includePoolStats,
      pools: topAllPools.length,
    })

    if (config.includePoolStats) {
      const mapped = await Promise.all(
        topAllPools.map(async (pool) => {
          const change = await calculatePoolLiquidityChange24hPercent(pool)
          return {
            ...pool,
            totalLiquidityPercentChange24h: { value: change.toString() },
          } as PoolStats
        }),
      )
      topAllPools = mapped
      topV2Pools = mapped.filter((p): p is PoolStatsV2 => p.protocolVersion === 'V2')
      topV3Pools = mapped.filter((p): p is PoolStatsV3 => p.protocolVersion === 'V3')
      topV4Pools = mapped.filter((p): p is PoolStatsV4 => p.protocolVersion === 'V4')
      logExplorePhase('post_liquidity_change_24h_enrich', { pools: mapped.length })
    }

    const protocolConfig = loadProtocolStatsConfig()
    const topTokenBucketLimit = Math.min(
      DEFAULT_TOP_BUCKET_LIMIT,
      config.defaultTokenLimit,
      config.maxTokenLimit
    )
    // Protocol charts reuse this request's pool snapshot (chainId=1 vs ALL_NETWORKS both: one getLocalPoolsByChainId above).
    const [embeddedProtocol, rawTxSnapshot] = await Promise.all([
      loadExplorerEmbeddedProtocolCharts(chainIdNorm, protocolConfig, localPools),
      Promise.resolve(collectTransactionsForExploreSnapshot(chainIdNorm, isAllNetworks)),
    ])
    logExplorePhase('embedded_protocol_and_tx_snapshot', {
      txSnapshotRows: rawTxSnapshot.length,
      tvlPointsV3: embeddedProtocol.dailyProtocolTvl?.v3?.length ?? 0,
    })
    const topTokensEmbedded = buildTopTokensEmbedded(
      config.includeTokenStats ? tokenStats || [] : [],
      topTokenBucketLimit
    )
    const transactionStatsEmbedded = buildEmbeddedTransactionStats(rawTxSnapshot)

    // ✅ 使用严格的类型声明，使用限制后的 top pools；stats 内嵌字段与 uniswap.explore.v1.ExplorerStats 对齐
    const response: ExploreStatsResponse = {
      stats: {
        poolStats: config.includePoolStats ? topAllPools : [], // Union type: all versions combined
        poolStatsV2: config.includePoolStats ? topV2Pools : [], // Strict V2 type
        poolStatsV3: config.includePoolStats ? topV3Pools : [], // Strict V3 type
        poolStatsV4: config.includePoolStats ? topV4Pools : [], // Strict V4 type
        tokenStats: config.includeTokenStats ? (tokenStats || []) : [],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: embeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: embeddedProtocol.historicalProtocolVolume,
        topTokens: topTokensEmbedded,
        transactionStats: transactionStatsEmbedded,
      },
    }

    getLogger().info('getExploreStats: Returning response', {
      chainId: chainIdNorm,
      responseStats: {
        poolStatsCount: response.stats.poolStats.length,
        poolStatsV2Count: response.stats.poolStatsV2.length,
        poolStatsV3Count: response.stats.poolStatsV3.length,
        poolStatsV4Count: response.stats.poolStatsV4.length,
        tokenStatsCount: response.stats.tokenStats?.length || 0,
        transactionStatsCount: response.stats.transactionStats?.length ?? 0,
        topTokensDailyCount: response.stats.topTokens?.daily.length ?? 0,
        tvlPointsV3: response.stats.dailyProtocolTvl?.v3.length ?? 0,
      },
    })

    // Validate response before returning (if validation is enabled)
    if (config.enableValidation) {
      const validation = validateExploreStatsResponseLightweight(response)
      if (!validation.valid) {
        getLogger().warn('getExploreStats: Response validation failed', {
          chainId: chainIdNorm,
          error: validation.error,
        })
      }
    }

    if (config.includeTokenStats && tokenStats.length > 0) {
      scheduleTokenProjectTokensPrefetch(
        collectProjectIdsForPrefetch(
          tokenStats.map((token: LocalTokenData) => {
            const address = token.id?.includes(':')
              ? token.id.split(':')[1]
              : token.address || token.id || ''
            const tokenChain = (token.chain as Chain) || chainIdToChain(chainIdNorm)
            const key =
              tokenChain && address ? `${tokenChain}:${address.toLowerCase()}` : ''
            const projectData = key ? projectDataMap.get(key) : undefined
            return {
              projectId: projectData?.id ?? token.project?.id,
              project: token.project,
            }
          }),
        ),
      )
    }

    // Cache the response using unified cache utility (if caching is enabled)
    if (config.enableCache) {
      try {
        // TTL：ALL_NETWORKS 使用更长 TTL，单链使用 config.cacheTTL
        const ttlMs = getExploreStatsTTLMs(chainIdNorm)
        setCached(cacheKey, response, ttlMs)
        if (config.enableDetailedLogging) {
          getLogger().debug('getExploreStats: Cached response', {
            chainId: chainIdNorm,
            cacheKey: CacheKeys.parse(cacheKey),
            ttlMs,
          })
        }
      } catch (cacheError) {
        // Log cache error but don't fail the request
        getLogger().warn('getExploreStats: Failed to cache response', {
          chainId: chainIdNorm,
          cacheKey,
          error: cacheError instanceof Error ? cacheError.message : String(cacheError),
        })
      }
    }

    return response
  } catch (error) {
    getLogger().error('getExploreStats: Error fetching explore stats', {
      chainId: typeof chainId !== 'undefined' ? chainId : 'undefined',
      error: error instanceof Error ? error.message : String(error),
    })
    throw error
  }
}

/**
 * Clear explore stats cache for a specific chain or all chains
 * Uses unified cache utility to clear specific cache keys
 *
 * @param chainId - Optional chain ID to clear cache for. If undefined, clears cache for ALL_NETWORKS only.
 *                  To clear all caches (including all individual chains), pass 'ALL' as chainId
 * @returns number - Number of cache keys cleared
 *
 * @example
 * ```typescript
 * // Clear cache for a specific chain
 * clearExploreStatsCache('1') // Clear Ethereum cache
 *
 * // Clear cache for all networks (aggregated data)
 * clearExploreStatsCache() // Clear ALL_NETWORKS cache
 *
 * // Clear all caches (all chains + ALL_NETWORKS)
 * clearExploreStatsCache('ALL') // Clear all explore stats caches
 * ```
 */
export async function clearExploreStatsCache(chainId?: string): Promise<number> {
  let clearedCount = 0

  // Import cache utilities
  const { getAllCacheKeys, clearCacheKey } = await import('../graphql/utils/graphQLcache.js')

  const allKeys = getAllCacheKeys()

  // If chainId is 'ALL', clear all exploreStats cache entries
  if (chainId === 'ALL') {
    for (const key of allKeys) {
      if (key.startsWith('exploreStats:')) {
        clearCacheKey(key)
        clearedCount++
      }
    }

    getLogger().info('getExploreStats: All caches cleared', {
      clearedCount,
      pattern: 'exploreStats:*',
    })
    return clearedCount
  }

  // Per-chain: match CacheKeyBuilder segment boundary (avoid exploreStats:1.* matching exploreStats:12:…)
  const targetChainId = normalizeChainIdForRest(chainId)

  for (const key of allKeys) {
    if (CacheKeys.cacheKeyMatchesExploreStatsChainId(key, targetChainId)) {
      clearCacheKey(key)
      clearedCount++
    }
  }

  getLogger().info('getExploreStats: Cache cleared', {
    chainId: targetChainId,
    clearedCount,
    note: 'Cleared keys for this chainId segment only (exploreStats:<chainId> or exploreStats:<chainId>:<hash>)',
  })

  return clearedCount
}

/**
 * Clear expired EXPLORE_STATS cache entries from unified cache (graphQLcache).
 * Keys are cleared when age >= TTL (EXPLORE_STATS_CACHE_TTL, default 30min).
 *
 * Dynamic import keeps `CacheCleanupManager` off the hot path until cleanup runs.
 */
export async function cleanupExploreStatsCache(): Promise<void> {
  const { cleanupByCacheType } = await import('../graphql/utils/CacheCleanupManager.js')
  const cleared = cleanupByCacheType('EXPLORE_STATS')
  const effectiveConfig = loadExploreStatsConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    getLogger().debug('ExploreStats: Cleaned expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeExploreStatsCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    // 注册 Explore Stats 清理策略
    // TTL: 30分钟（EXPLORE_STATS），前端轮询: 很少直接轮询，主要通过查询触发
    // 清理间隔: 15分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('exploreStats', {
      interval: getRecommendedCleanupInterval('EXPLORE_STATS', {
        frontendPollingInterval: 5 * 60 * 1000, // 前端5分钟轮询（如果使用）
      }),
      cleanupFn: cleanupExploreStatsCache,
      description: 'Explore Stats 缓存清理（15分钟间隔，TTL=30分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）；Jest / 关缓存 / 显式禁止 GraphQL 清理调度时跳过（与 graphQLcache 的 skipGraphqlCacheCleanupScheduler 语义对齐）
const skipExploreStatsPeriodicCleanup =
  process.env.NODE_ENV === 'test' ||
  process.env.JEST_WORKER_ID !== undefined ||
  process.env.DISABLE_CACHE === 'true' ||
  process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD === '1' ||
  process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD === 'true'

if (typeof setInterval !== 'undefined' && !skipExploreStatsPeriodicCleanup) {
  setTimeout(async () => {
    await initializeExploreStatsCleanup()
  }, 1000) // 延迟1秒初始化，确保 CacheCleanupManager 已加载
}

