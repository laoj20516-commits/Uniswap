/**
 * Protocol Stats Service
 *
 * Shared protocol-level aggregation service reused by the GraphQL layer and REST/ConnectRPC
 * flows, built on `graphql/services/localDataService` historical/current snapshots and
 * `graphql/utils/graphQLcache`.
 */

import { getLogger } from '../utils/logger.js'
import { TimestampedAmount } from '../types/graphql.js'
import { getChainFromChainId, getChainId } from '../graphql/services/chainService.js'
import type { LocalPoolData } from './exploreStatsService.types.js'
import { getLocalPoolsByChainId, getHistoricalProtocolStats } from '../graphql/services/localDataService.js'
import { ProtocolStatsConfig, DEFAULT_PROTOCOL_STATS_CONFIG } from './config/protocolStatsConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached, hasCached } from '../graphql/utils/graphQLcache.js'
import { getProtocolStatsTTLMs } from './routeCacheTTL.js'
import type { HistoricalProtocolStatsDataPointStructure } from '../types/dataSource.types.js'
import {
  ALL_NETWORKS_AGGREGATION_CHAINS,
  isAllNetworksRequest,
  normalizeChainIdForRest,
} from '../constants/enabledChains.js'
import {
  generateTimestamp,
  getTimestampDaysAgo,
  msToUnix,
  normalizeProtocolHistoricalTimestampToUnixSeconds,
} from './time-helpers/index.js'

/**
 * Simplified TimestampedAmount type for ProtocolStats
 * Only includes fields used by frontend: timestamp and value
 * This reduces payload size and matches frontend expectations exactly
 */
type ProtocolStatsTimestampedAmount = Pick<TimestampedAmount, 'timestamp' | 'value'>

function toSafeFiniteNumber(value: number, maxValue: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0
  }
  return Math.min(value, maxValue)
}

function clampProtocolTvl(value: number, max: number): number {
  if (!isFinite(value) || value < 0) {
    return 0
  }
  return value > max ? 0 : value
}

function clampProtocolVolume(value: number, max: number): number {
  if (!isFinite(value) || value < 0) {
    return 0
  }
  return value > max ? 0 : value
}

/**
 * Validate and filter historical protocol stats data point
 * Ensures all values are within safe bounds for frontend rendering
 */
function validateHistoricalStatsPoint(
  point: HistoricalProtocolStatsDataPointStructure,
  config: ProtocolStatsConfig
): boolean {
  // 时间戳统一由 time-helpers 解释；此处不因「非日历 Unix」剔除整文件（见 normalizeProtocolHistoricalTimestampToUnixSeconds）
  if (!Number.isFinite(point.timestamp) || point.timestamp <= 0) {
    return false
  }

  // Validate TVL values are within safe bounds
  const tvlValues = [point.tvl.v2, point.tvl.v3, point.tvl.v4]
  for (let i = 0; i < tvlValues.length; i++) {
    const value = tvlValues[i]
    const version = ['v2', 'v3', 'v4'][i]
    if (!isFinite(value) || value < 0 || value > config.maxSafeTvlValue) {
      // Only log in verbose mode to reduce log noise
      if (config.enableDetailedLogging) {
        getLogger().debug('validateHistoricalStatsPoint: TVL value out of safe bounds, filtering point', {
          timestamp: point.timestamp,
          version,
          value,
          maxSafeValue: config.maxSafeTvlValue,
          note: 'This data point will be excluded to ensure frontend compatibility',
        })
      }
      return false
    }
  }

  // Validate volume values are within safe bounds
  const volumeValues = [point.volume.v2, point.volume.v3, point.volume.v4]
  for (let i = 0; i < volumeValues.length; i++) {
    const value = volumeValues[i]
    const version = ['v2', 'v3', 'v4'][i]
    if (!isFinite(value) || value < 0 || value > config.maxSafeVolumeValue) {
      // Only log in verbose mode to reduce log noise
      if (config.enableDetailedLogging) {
        getLogger().debug('validateHistoricalStatsPoint: Volume value out of safe bounds, filtering point', {
          timestamp: point.timestamp,
          version,
          value,
          maxSafeValue: config.maxSafeVolumeValue,
          note: 'This data point will be excluded to ensure frontend compatibility',
        })
      }
      return false
    }
  }

  return true
}

/**
 * Load historical protocol stats data from localDataService
 * Validates and filters data to ensure frontend compatibility
 */
function loadHistoricalProtocolStats(config: ProtocolStatsConfig): Record<string, HistoricalProtocolStatsDataPointStructure[]> {
  try {
    // Get historical protocol stats from localDataService
    const rawData = getHistoricalProtocolStats()

    // Validate and filter data points for each chain
    const validatedData: Record<string, HistoricalProtocolStatsDataPointStructure[]> = {}
    let totalPoints = 0
    let filteredPoints = 0

    for (const [chainIdStr, points] of Object.entries(rawData || {})) {
      // points is Array<HistoricalProtocolStatsDataPoint> (单层数组，不是嵌套数组)
      if (!Array.isArray(points) || points.length === 0) {
        getLogger().warn('loadHistoricalProtocolStats: Invalid data format for chain', { chainIdStr })
        continue
      }

      // 实际文件格式是单层数组，直接使用
      const validatedPoints: HistoricalProtocolStatsDataPointStructure[] = []
      for (const point of points) {
        // 验证 point 是有效的 HistoricalProtocolStatsDataPoint
        if (!point || typeof point !== 'object' || !('timestamp' in point) || !('tvl' in point) || !('volume' in point)) {
          continue
        }

        totalPoints++
        if (validateHistoricalStatsPoint(point as HistoricalProtocolStatsDataPointStructure, config)) {
          validatedPoints.push(point as HistoricalProtocolStatsDataPointStructure)
        } else {
          filteredPoints++
        }
      }

      if (validatedPoints.length > 0) {
        validatedData[chainIdStr] = validatedPoints
      }
    }

    if (filteredPoints > 0 && config.enableDetailedLogging) {
      getLogger().info('loadHistoricalProtocolStats: Filtered invalid data points', {
        totalPoints,
        filteredPoints,
        remainingPoints: totalPoints - filteredPoints,
        note: 'Invalid points were excluded to ensure frontend can render correctly',
      })
    }

    return validatedData
  } catch (error) {
    getLogger().debug('Failed to load historical protocol stats, will use placeholder data', {
      error: error instanceof Error ? error.message : String(error),
    })
    return {}
  }
}


/**
 * Get timestamp for 24 hours ago (Unix seconds).
 * Uses time-helpers for consistent time source and interval.
 */
function getPreviousDayTimestamp(): number {
  return msToUnix(getTimestampDaysAgo(1))
}

/**
 * Aggregate protocol TVL and volume from the given pools.
 * 调用方已通过 getLocalPoolsByChainId(chainId) 取得单链或全量数据，此处仅做数值聚合。
 */
function aggregateProtocolStats(
  pools: LocalPoolData[],
  config: ProtocolStatsConfig
): {
  tvl: { v2: number; v3: number; v4: number }
  volume: { v2: number; v3: number; v4: number }
} {
  const stats = {
    tvl: { v2: 0, v3: 0, v4: 0 },
    volume: { v2: 0, v3: 0, v4: 0 },
  }

  for (const pool of pools) {
    const version = pool.protocolVersion

    // Skip pools with invalid protocol versions
    if (version !== 'V2' && version !== 'V3' && version !== 'V4') {
      getLogger().debug('aggregateProtocolStats: Skipping pool with invalid protocol version', {
        poolId: pool.id,
        version,
      })
      continue
    }

    // Aggregate TVL - ensure we handle NaN and Infinity values
    // Support multiple data formats from localPools.json to match frontend expectations
    let tvlValue = 0

    // Priority 1: totalValueLockedUSD as object with value property (most common format)
    if (typeof pool.totalValueLockedUSD === 'object' && pool.totalValueLockedUSD !== null) {
      if (typeof pool.totalValueLockedUSD.value === 'number') {
        tvlValue = isFinite(pool.totalValueLockedUSD.value) ? pool.totalValueLockedUSD.value : 0
      } else if (typeof pool.totalValueLockedUSD.value === 'string') {
        const parsed = parseFloat(pool.totalValueLockedUSD.value)
        tvlValue = isFinite(parsed) ? parsed : 0
      }
    }
    // Priority 2: totalValueLockedUSD as string
    else if (typeof pool.totalValueLockedUSD === 'string') {
      const parsed = parseFloat(pool.totalValueLockedUSD)
      tvlValue = isFinite(parsed) ? parsed : 0
    }
    // Priority 3: totalValueLockedUSD as number
    else if (typeof pool.totalValueLockedUSD === 'number') {
      tvlValue = isFinite(pool.totalValueLockedUSD) ? pool.totalValueLockedUSD : 0
    }
    // Priority 4: totalLiquidity as fallback (for backward compatibility)
    else if (typeof pool.totalLiquidity === 'string') {
      const parsed = parseFloat(pool.totalLiquidity)
      tvlValue = isFinite(parsed) ? parsed : 0
    }
    // Priority 5: totalLiquidity as number
    else if (typeof pool.totalLiquidity === 'number') {
      tvlValue = isFinite(pool.totalLiquidity) ? pool.totalLiquidity : 0
    }

    // Validate tvlValue is reasonable (not NaN, Infinity, or abnormally large)
    // This validation is critical for frontend rendering - values exceeding maxSafeTvlValue
    // can cause display issues, calculation errors, or UI overflow
    if (tvlValue > config.maxSafeTvlValue) {
      if (config.enableDetailedLogging) {
        getLogger().warn('aggregateProtocolStats: TVL value seems abnormally large - skipping to ensure frontend compatibility', {
          poolId: pool.id,
          chain: pool.chain,
          chainId: pool.chainId,
          version,
          tvlValue,
          maxSafeValue: config.maxSafeTvlValue,
          totalValueLockedUSD: pool.totalValueLockedUSD,
          totalLiquidity: pool.totalLiquidity,
          note: 'This pool\'s TVL will be excluded from aggregation to prevent frontend rendering issues',
        })
      }
      // Skip this pool's TVL if it's abnormally large to ensure frontend can render correctly
      tvlValue = 0
    }

    if (version === 'V2') {
      stats.tvl.v2 += tvlValue
    } else if (version === 'V3') {
      stats.tvl.v3 += tvlValue
    } else if (version === 'V4') {
      stats.tvl.v4 += tvlValue
    }

    // Aggregate volume - ensure we handle NaN and Infinity values
    // Support multiple data formats from localPools.json to match frontend expectations
    let volumeValue = 0

    // Priority 1: volumeUSD as object with value property (most common format)
    if (typeof pool.volumeUSD === 'object' && pool.volumeUSD !== null) {
      if (typeof pool.volumeUSD.value === 'number') {
        volumeValue = isFinite(pool.volumeUSD.value) ? pool.volumeUSD.value : 0
      } else if (typeof pool.volumeUSD.value === 'string') {
        const parsed = parseFloat(pool.volumeUSD.value)
        volumeValue = isFinite(parsed) ? parsed : 0
      }
    }
    // Priority 2: volumeUSD as string
    else if (typeof pool.volumeUSD === 'string') {
      const parsed = parseFloat(pool.volumeUSD)
      volumeValue = isFinite(parsed) ? parsed : 0
    }
    // Priority 3: volumeUSD as number
    else if (typeof pool.volumeUSD === 'number') {
      volumeValue = isFinite(pool.volumeUSD) ? pool.volumeUSD : 0
    }

    // Validate volumeValue is reasonable
    // This validation is critical for frontend rendering - values exceeding maxSafeVolumeValue
    // can cause display issues, calculation errors, or UI overflow
    if (volumeValue > config.maxSafeVolumeValue) {
      if (config.enableDetailedLogging) {
        getLogger().warn('aggregateProtocolStats: Volume value seems abnormally large - skipping to ensure frontend compatibility', {
          poolId: pool.id,
          chain: pool.chain,
          chainId: pool.chainId,
          version,
          volumeValue,
          maxSafeValue: config.maxSafeVolumeValue,
          volumeUSD: pool.volumeUSD,
          note: 'This pool\'s volume will be excluded from aggregation to prevent frontend rendering issues',
        })
      }
      // Skip this pool's volume if it's abnormally large to ensure frontend can render correctly
      volumeValue = 0
    }

    if (version === 'V2') {
      stats.volume.v2 += volumeValue
    } else if (version === 'V3') {
      stats.volume.v3 += volumeValue
    } else if (version === 'V4') {
      stats.volume.v4 += volumeValue
    }
  }

  // Ensure final stats are finite and within safe bounds for frontend rendering
  // Frontend expects these values to be within maxSafeTvlValue and maxSafeVolumeValue
  // to properly render charts, tables, and calculations without overflow or display issues
  // Only clamp values that exceed the threshold, but keep valid values even if they're large
  stats.tvl.v2 = isFinite(stats.tvl.v2) ? Math.min(stats.tvl.v2, config.maxSafeTvlValue) : 0
  stats.tvl.v3 = isFinite(stats.tvl.v3) ? Math.min(stats.tvl.v3, config.maxSafeTvlValue) : 0
  stats.tvl.v4 = isFinite(stats.tvl.v4) ? Math.min(stats.tvl.v4, config.maxSafeTvlValue) : 0
  stats.volume.v2 = isFinite(stats.volume.v2) ? Math.min(stats.volume.v2, config.maxSafeVolumeValue) : 0
  stats.volume.v3 = isFinite(stats.volume.v3) ? Math.min(stats.volume.v3, config.maxSafeVolumeValue) : 0
  stats.volume.v4 = isFinite(stats.volume.v4) ? Math.min(stats.volume.v4, config.maxSafeVolumeValue) : 0

  return stats
}

/**
 * Generate daily protocol TVL data
 * Returns current day and previous day data for change calculation
 *
 * @param currentStats - Current TVL stats by protocol version (v2, v3, v4)
 * @param previousStats - Previous day TVL stats (optional) for change calculation
 * @returns Daily protocol TVL data matching DailyProtocolTvl protobuf format
 */
function generateDailyProtocolTvl(
  currentStats: { v2: number; v3: number; v4: number },
  previousStats?: { v2: number; v3: number; v4: number }
): {
  v2: ProtocolStatsTimestampedAmount[]
  v3: ProtocolStatsTimestampedAmount[]
  v4: ProtocolStatsTimestampedAmount[]
} {
  const currentTimestamp = Math.max(0, Math.floor(Number(generateTimestamp('unix'))))
  const previousTimestamp = Math.max(0, Math.floor(getPreviousDayTimestamp()))
  const safeCurrentStats = {
    v2: toSafeFiniteNumber(currentStats.v2, Number.MAX_SAFE_INTEGER),
    v3: toSafeFiniteNumber(currentStats.v3, Number.MAX_SAFE_INTEGER),
    v4: toSafeFiniteNumber(currentStats.v4, Number.MAX_SAFE_INTEGER),
  }
  const safePreviousStats = previousStats
    ? {
        v2: toSafeFiniteNumber(previousStats.v2, Number.MAX_SAFE_INTEGER),
        v3: toSafeFiniteNumber(previousStats.v3, Number.MAX_SAFE_INTEGER),
        v4: toSafeFiniteNumber(previousStats.v4, Number.MAX_SAFE_INTEGER),
      }
    : undefined

  // Generate current day data (only include fields used by frontend: timestamp and value)
  const currentDayV2: ProtocolStatsTimestampedAmount[] = [
    {
      timestamp: currentTimestamp,
      value: safeCurrentStats.v2,
    },
  ]
  const currentDayV3: ProtocolStatsTimestampedAmount[] = [
    {
      timestamp: currentTimestamp,
      value: safeCurrentStats.v3,
    },
  ]
  const currentDayV4: ProtocolStatsTimestampedAmount[] = [
    {
      timestamp: currentTimestamp,
      value: safeCurrentStats.v4,
    },
  ]

  // Generate previous day data if available (only include fields used by frontend)
  const previousDayV2: ProtocolStatsTimestampedAmount[] = safePreviousStats
    ? [
        {
          timestamp: previousTimestamp,
          value: safePreviousStats.v2,
        },
      ]
    : []
  const previousDayV3: ProtocolStatsTimestampedAmount[] = safePreviousStats
    ? [
        {
          timestamp: previousTimestamp,
          value: safePreviousStats.v3,
        },
      ]
    : []
  const previousDayV4: ProtocolStatsTimestampedAmount[] = safePreviousStats
    ? [
        {
          timestamp: previousTimestamp,
          value: safePreviousStats.v4,
        },
      ]
    : []

  // Combine and sort by timestamp (descending) for each version
  return {
    v2: [...currentDayV2, ...previousDayV2].sort((a, b) => b.timestamp - a.timestamp),
    v3: [...currentDayV3, ...previousDayV3].sort((a, b) => b.timestamp - a.timestamp),
    v4: [...currentDayV4, ...previousDayV4].sort((a, b) => b.timestamp - a.timestamp),
  }
}

/**
 * Generate historical protocol volume data (monthly)
 * Returns current day and previous day data for change calculation
 *
 * @param currentStats - Current volume stats by protocol version (v2, v3, v4)
 * @param previousStats - Previous day volume stats (optional) for change calculation
 * @returns Historical protocol volume data matching VolumeSplit protobuf format
 */
function generateHistoricalProtocolVolume(
  currentStats: { v2: number; v3: number; v4: number },
  previousStats?: { v2: number; v3: number; v4: number }
): {
  v2: ProtocolStatsTimestampedAmount[]
  v3: ProtocolStatsTimestampedAmount[]
  v4: ProtocolStatsTimestampedAmount[]
} {
  const currentTimestamp = Math.max(0, Math.floor(Number(generateTimestamp('unix'))))
  const previousTimestamp = Math.max(0, Math.floor(getPreviousDayTimestamp()))
  const safeCurrentStats = {
    v2: toSafeFiniteNumber(currentStats.v2, Number.MAX_SAFE_INTEGER),
    v3: toSafeFiniteNumber(currentStats.v3, Number.MAX_SAFE_INTEGER),
    v4: toSafeFiniteNumber(currentStats.v4, Number.MAX_SAFE_INTEGER),
  }
  const safePreviousStats = previousStats
    ? {
        v2: toSafeFiniteNumber(previousStats.v2, Number.MAX_SAFE_INTEGER),
        v3: toSafeFiniteNumber(previousStats.v3, Number.MAX_SAFE_INTEGER),
        v4: toSafeFiniteNumber(previousStats.v4, Number.MAX_SAFE_INTEGER),
      }
    : undefined

  // Generate current day data (only include fields used by frontend: timestamp and value)
  const currentDayV2: ProtocolStatsTimestampedAmount[] = [
    {
      timestamp: currentTimestamp,
      value: safeCurrentStats.v2,
    },
  ]
  const currentDayV3: ProtocolStatsTimestampedAmount[] = [
    {
      timestamp: currentTimestamp,
      value: safeCurrentStats.v3,
    },
  ]
  const currentDayV4: ProtocolStatsTimestampedAmount[] = [
    {
      timestamp: currentTimestamp,
      value: safeCurrentStats.v4,
    },
  ]

  // Generate previous day data if available (only include fields used by frontend)
  const previousDayV2: ProtocolStatsTimestampedAmount[] = safePreviousStats
    ? [
        {
          timestamp: previousTimestamp,
          value: safePreviousStats.v2,
        },
      ]
    : []
  const previousDayV3: ProtocolStatsTimestampedAmount[] = safePreviousStats
    ? [
        {
          timestamp: previousTimestamp,
          value: safePreviousStats.v3,
        },
      ]
    : []
  const previousDayV4: ProtocolStatsTimestampedAmount[] = safePreviousStats
    ? [
        {
          timestamp: previousTimestamp,
          value: safePreviousStats.v4,
        },
      ]
    : []

  // Combine and sort by timestamp (descending) for each version
  return {
    v2: [...currentDayV2, ...previousDayV2].sort((a, b) => b.timestamp - a.timestamp),
    v3: [...currentDayV3, ...previousDayV3].sort((a, b) => b.timestamp - a.timestamp),
    v4: [...currentDayV4, ...previousDayV4].sort((a, b) => b.timestamp - a.timestamp),
  }
}

/** Optional inputs for {@link getProtocolStats} (e.g. exploreStats reuses one local pool snapshot). */
export type GetProtocolStatsOptions = {
  /**
   * Pools already loaded for this `chainId` (same snapshot as explore). On cache miss, skips a second
   * `getLocalPoolsByChainId` read. Cache hit path is unchanged (pools not consulted).
   */
  preloadedPools?: readonly LocalPoolData[]
}

/**
 * Get protocol statistics
 * Aggregates TVL and volume data from local pools
 */
export async function getProtocolStats(
  chainId?: string,
  config: ProtocolStatsConfig = DEFAULT_PROTOCOL_STATS_CONFIG,
  options?: GetProtocolStatsOptions
): Promise<{
  dailyProtocolTvl: {
    v2: ProtocolStatsTimestampedAmount[]
    v3: ProtocolStatsTimestampedAmount[]
    v4: ProtocolStatsTimestampedAmount[]
  }
  historicalProtocolVolume: {
    Month: {
      v2: ProtocolStatsTimestampedAmount[]
      v3: ProtocolStatsTimestampedAmount[]
      v4: ProtocolStatsTimestampedAmount[]
    }
  }
}> {
  try {
    const chainIdNorm = normalizeChainIdForRest(chainId)
    // Check cache first (if caching is enabled)
    const cacheKey = CacheKeys.protocolStats({ chainId: chainIdNorm })
    if (config.enableCache) {
      // ✅ 使用顶部导入的 hasCached，保持一致性
      // Use hasCached imported at top, maintain consistency
      if (hasCached(cacheKey)) {
        const cached = getCached<{
          dailyProtocolTvl: {
            v2: ProtocolStatsTimestampedAmount[]
            v3: ProtocolStatsTimestampedAmount[]
            v4: ProtocolStatsTimestampedAmount[]
          }
          historicalProtocolVolume: {
            Month: {
              v2: ProtocolStatsTimestampedAmount[]
              v3: ProtocolStatsTimestampedAmount[]
              v4: ProtocolStatsTimestampedAmount[]
            }
          }
        }>(cacheKey)
        // cached can be null if it was cached as null (negative cache)
        // However, getProtocolStats should never return null (it either returns a response or throws)
        // This check is defensive programming to handle edge cases
        if (cached !== null && cached !== undefined) {
          if (config.enableDetailedLogging) {
            getLogger().debug('getProtocolStats: Cache HIT', { chainId: chainIdNorm, cacheKey: CacheKeys.parse(cacheKey) })
          }
          return cached
        } else {
          // Cached null value (should not happen, but handle defensively)
          getLogger().warn('getProtocolStats: Cached null value detected (unexpected)', { chainId: chainIdNorm, cacheKey: CacheKeys.parse(cacheKey) })
          // Continue to fetch fresh data instead of returning null
        }
      }
    }

    // ✅ 统一传 chainIdNorm（含 'ALL_NETWORKS'）给 localDataService；explore 等可注入同一次已加载的快照避免重复读
    const pools =
      options?.preloadedPools != null
        ? [...options.preloadedPools]
        : (getLocalPoolsByChainId(chainIdNorm) as LocalPoolData[])

    if (pools.length === 0) {
      getLogger().warn('getProtocolStats: No pools data available')
      const emptyResult = {
        dailyProtocolTvl: {
          v2: [],
          v3: [],
          v4: [],
        },
        historicalProtocolVolume: {
          Month: {
            v2: [],
            v3: [],
            v4: [],
          },
        },
      }
      // Cache empty result to avoid repeated file reads
      if (config.enableCache) {
        try {
          const ttlMs = getProtocolStatsTTLMs(chainIdNorm)
          setCached(cacheKey, emptyResult, ttlMs)
          if (config.enableDetailedLogging) {
            getLogger().debug('getProtocolStats: Cached empty result', {
              chainId: chainIdNorm,
              cacheKey,
              ttlMs,
            })
          }
        } catch (cacheError) {
          // Log cache error but don't fail the request
          getLogger().warn('getProtocolStats: Failed to cache empty result', {
            chainId: chainIdNorm,
            cacheKey,
            error: cacheError instanceof Error ? cacheError.message : String(cacheError),
          })
        }
      }
      return emptyResult
    }

    // 聚合当前 TVL/volume（pools 已由 getLocalPoolsByChainId 按 chainId 过滤或全量）
    const currentStats = aggregateProtocolStats(pools, config)

    // Try to load historical protocol stats data (if enabled)
    const historicalStats = config.useHistoricalData ? loadHistoricalProtocolStats(config) : {}

    // Calculate previous day stats from historical data if available
    let previousStats: { v2: number; v3: number; v4: number } | undefined
    let previousVolumeStats: { v2: number; v3: number; v4: number } | undefined

    const oneDayAgo = getPreviousDayTimestamp()

    // Find the chain ID(s) to use
    let chainIdsToCheck: string[] = []
    if (!isAllNetworksRequest(chainIdNorm)) {
      chainIdsToCheck = [chainIdNorm]
    } else {
      // 与前端 SUPPORTED_CHAIN_IDS 完全一致（enabledChains.ALL_NETWORKS_AGGREGATION_CHAINS，15 条主网）
      chainIdsToCheck = ALL_NETWORKS_AGGREGATION_CHAINS.map((chain) => {
        const chainIdNum = getChainId(chain)
        return String(chainIdNum)
      })
    }

    // Try to find historical data points near one day ago（Unix 窗口比较统一用 time-helpers 规范化后的秒）
    for (const chainIdStr of chainIdsToCheck) {
      const chainHistoricalData = historicalStats[chainIdStr]
      if (chainHistoricalData && chainHistoricalData.length > 0) {
        // Find the closest data point to one day ago (within tolerance range)
        const toleranceStart = oneDayAgo - config.historicalDataTolerance
        const toleranceEnd = oneDayAgo + config.historicalDataTolerance

        const relevantPoints = chainHistoricalData.filter((point) => {
          const unix = normalizeProtocolHistoricalTimestampToUnixSeconds(point.timestamp)
          return unix != null && unix >= toleranceStart && unix <= toleranceEnd
        })

        if (relevantPoints.length > 0) {
          // Use the closest point to one day ago
          const closestPoint = relevantPoints.reduce((closest, current) => {
            const cu = normalizeProtocolHistoricalTimestampToUnixSeconds(current.timestamp) ?? current.timestamp
            const cl = normalizeProtocolHistoricalTimestampToUnixSeconds(closest.timestamp) ?? closest.timestamp
            const closestDiff = Math.abs(cl - oneDayAgo)
            const currentDiff = Math.abs(cu - oneDayAgo)
            return currentDiff < closestDiff ? current : closest
          })

          // Validate and sanitize historical stats before using
          // Ensure all values are within safe bounds for frontend rendering
          previousStats = {
            v2: isFinite(closestPoint.tvl.v2) && closestPoint.tvl.v2 <= config.maxSafeTvlValue ? closestPoint.tvl.v2 : 0,
            v3: isFinite(closestPoint.tvl.v3) && closestPoint.tvl.v3 <= config.maxSafeTvlValue ? closestPoint.tvl.v3 : 0,
            v4: isFinite(closestPoint.tvl.v4) && closestPoint.tvl.v4 <= config.maxSafeTvlValue ? closestPoint.tvl.v4 : 0,
          }
          previousVolumeStats = {
            v2: isFinite(closestPoint.volume.v2) && closestPoint.volume.v2 <= config.maxSafeVolumeValue ? closestPoint.volume.v2 : 0,
            v3: isFinite(closestPoint.volume.v3) && closestPoint.volume.v3 <= config.maxSafeVolumeValue ? closestPoint.volume.v3 : 0,
            v4: isFinite(closestPoint.volume.v4) && closestPoint.volume.v4 <= config.maxSafeVolumeValue ? closestPoint.volume.v4 : 0,
          }

          if (config.enableDetailedLogging) {
            getLogger().debug('getProtocolStats: Using historical stats from historicalProtocolStats.json', {
              chainId: chainIdStr,
              historicalTimestamp: closestPoint.timestamp,
              targetTimestamp: oneDayAgo,
              previousStats,
              previousVolumeStats,
              note: 'Values validated and sanitized for frontend compatibility',
            })
          }
          break
        }
      }
    }

    // 无法匹配日历窗口时：按链对时间序排序，取倒数第二个点累加（合成时间戳 / 非标准刻度的序数回退）
    if (!previousStats && config.useHistoricalData) {
      let aggTvl: { v2: number; v3: number; v4: number } | undefined
      let aggVol: { v2: number; v3: number; v4: number } | undefined
      for (const chainIdStr of chainIdsToCheck) {
        const chainHistoricalData = historicalStats[chainIdStr]
        if (!chainHistoricalData || chainHistoricalData.length < 2) {
          continue
        }
        const sorted = [...chainHistoricalData].sort((a, b) => a.timestamp - b.timestamp)
        const prev = sorted[sorted.length - 2]!
        if (!aggTvl) {
          aggTvl = { v2: 0, v3: 0, v4: 0 }
          aggVol = { v2: 0, v3: 0, v4: 0 }
        }
        aggTvl.v2 += clampProtocolTvl(prev.tvl.v2, config.maxSafeTvlValue)
        aggTvl.v3 += clampProtocolTvl(prev.tvl.v3, config.maxSafeTvlValue)
        aggTvl.v4 += clampProtocolTvl(prev.tvl.v4, config.maxSafeTvlValue)
        aggVol!.v2 += clampProtocolVolume(prev.volume.v2, config.maxSafeVolumeValue)
        aggVol!.v3 += clampProtocolVolume(prev.volume.v3, config.maxSafeVolumeValue)
        aggVol!.v4 += clampProtocolVolume(prev.volume.v4, config.maxSafeVolumeValue)
      }
      if (aggTvl && aggVol) {
        previousStats = aggTvl
        previousVolumeStats = aggVol
        if (config.enableDetailedLogging) {
          getLogger().debug('getProtocolStats: Ordinal fallback (second-to-last point per chain)', {
            chainId: chainIdNorm,
            chainsChecked: chainIdsToCheck.length,
          })
        }
      }
    }

    // Fallback to placeholder approach if historical data not available
    if (!previousStats) {
      previousStats = {
        v2: currentStats.tvl.v2 * 0.9,
        v3: currentStats.tvl.v3 * 0.9,
        v4: currentStats.tvl.v4 * 0.9,
      }

      previousVolumeStats = {
        v2: currentStats.volume.v2 * 0.9,
        v3: currentStats.volume.v3 * 0.9,
        v4: currentStats.volume.v4 * 0.9,
      }

      if (config.enableDetailedLogging) {
        getLogger().debug('getProtocolStats: Using placeholder historical stats (90% of current)', {
          chainId,
          previousStats,
          previousVolumeStats,
        })
      }
    }

    // Generate daily protocol TVL
    const dailyProtocolTvl = generateDailyProtocolTvl(currentStats.tvl, previousStats)

    // Generate historical protocol volume
    const historicalProtocolVolume = {
      Month: generateHistoricalProtocolVolume(currentStats.volume, previousVolumeStats),
    }

    const result = {
      dailyProtocolTvl,
      historicalProtocolVolume,
    }

    // Cache the result (if caching is enabled)
    if (config.enableCache) {
      try {
        const ttlMs = getProtocolStatsTTLMs(chainIdNorm)
        setCached(cacheKey, result, ttlMs)
        if (config.enableDetailedLogging) {
          getLogger().debug('getProtocolStats: Cached result', {
            chainId,
            cacheKey,
            ttlMs,
          })
        }
      } catch (cacheError) {
        // Log cache error but don't fail the request
        getLogger().warn('getProtocolStats: Failed to cache result', {
          chainId,
          cacheKey,
          error: cacheError instanceof Error ? cacheError.message : String(cacheError),
        })
      }
    }

    if (config.enableDetailedLogging) {
      getLogger().info('getProtocolStats: Protocol stats aggregated', {
        chainId: chainIdNorm,
        totalPools: pools.length,
        filteredPools: !isAllNetworksRequest(chainIdNorm) ? pools.filter((p) => {
          const chainIdNum = parseInt(chainIdNorm, 10)
          if (!isNaN(chainIdNum)) {
            const targetChain = getChainFromChainId(chainIdNum)
            return targetChain ? p.chain === targetChain : false
          }
          return true
        }).length : pools.length,
        tvl: currentStats.tvl,
        volume: currentStats.volume,
        dailyProtocolTvl: {
          v2: { count: dailyProtocolTvl.v2.length, latest: dailyProtocolTvl.v2[0]?.value },
          v3: { count: dailyProtocolTvl.v3.length, latest: dailyProtocolTvl.v3[0]?.value },
          v4: { count: dailyProtocolTvl.v4.length, latest: dailyProtocolTvl.v4[0]?.value },
        },
      })
    }

    return result
  } catch (error) {
    getLogger().error('Error in getProtocolStats:', error)
    throw error
  }
}

/** Sum latest historical protocol stats points per chain (ALL_NETWORKS aggregation helper). */
export function aggregateCurrentStatsFromHistoricalLatest(
  historical: Record<string, HistoricalProtocolStatsDataPointStructure[]>,
  chainIds: string[],
  _config: ProtocolStatsConfig,
): {
  tvl: { v2: number; v3: number; v4: number }
  volume: { v2: number; v3: number; v4: number }
} {
  const tvl = { v2: 0, v3: 0, v4: 0 }
  const volume = { v2: 0, v3: 0, v4: 0 }
  for (const chainId of chainIds) {
    const points = historical[chainId]
    if (!points?.length) {
      continue
    }
    const latest = points.reduce((best, point) =>
      point.timestamp > best.timestamp ? point : best,
    )
    tvl.v2 += latest.tvl.v2
    tvl.v3 += latest.tvl.v3
    tvl.v4 += latest.tvl.v4
    volume.v2 += latest.volume.v2
    volume.v3 += latest.volume.v3
    volume.v4 += latest.volume.v4
  }
  return { tvl, volume }
}
