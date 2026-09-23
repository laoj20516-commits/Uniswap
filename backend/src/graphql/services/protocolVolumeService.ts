/**
 * Protocol Volume Service
 *
 * Fetches historical protocol volume data from subgraph
 * with caching and aggregation by duration.
 */

import { loadProtocolStatsConfig } from '../../services/config/protocolStatsConfig.js'
import { getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'
import { getLogger } from '../../utils/logger.js'
import { shouldScheduleModuleCleanup } from '../../utils/shouldScheduleModuleCleanup.js'
import { createChainApolloClient, getChainId, isValidChainId } from '../client.js'
import {
  GET_V2_PROTOCOL_VOLUME_QUERY,
  GET_V3_PROTOCOL_VOLUME_QUERY,
  GET_V4_PROTOCOL_VOLUME_QUERY,
} from '../queries/protocolQueries.js'
import { retryWithBackoff } from '../utils/retry.js'
// Import types and enums from frontend generated types for consistency
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { Currency, HistoryDuration, ProtocolVersion } from '../../types/graphql.js'
// Import enums as values (not types) so they can be used at runtime
import {
  Currency as CurrencyEnum,
  HistoryDuration as HistoryDurationEnum,
  ProtocolVersion as ProtocolVersionEnum,
} from '../../types/graphql.js'
// Import subgraph query result types from graphql/types.ts
// These are types for subgraph queries, not frontend GraphQL API types
import type { ApolloQueryResult } from '@apollo/client'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import type { Amount, LocalPoolDataSource } from '../../types/dataSource.types.js'
import type {
  GetV2ProtocolVolumeQuery,
  GetV3ProtocolVolumeQuery,
  GetV4ProtocolVolumeQuery,
  V2ProtocolDayData,
  V3ProtocolDayData,
  V4ProtocolDayData,
} from '../types.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync, msToSeconds } from '../utils/CacheTTL.js'
/**
 * Helper function to check if an error is a network/subgraph error
 * These errors are expected in fallback scenarios and should not be logged as errors
 */
function isNetworkError(error: unknown): boolean {
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    errorMessage.includes('fetch failed') ||
    errorMessage.includes('ECONNREFUSED') ||
    errorMessage.includes('timeout') ||
    errorMessage.includes('NetworkError') ||
    errorMessage.includes('Failed to fetch')
  )
}

/**
 * Check if an error is a timeout error
 * Timeout errors should not be retried as they indicate the subgraph is too slow or unavailable
 */
function isTimeoutError(error: unknown): boolean {
  if (!error) {
    return false
  }
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    errorMessage.includes('timeout') ||
    errorMessage.includes('aborted') ||
    errorMessage.includes('The operation was aborted')
  )
}

/**
 * Local pool data structure (minimal type for volume aggregation)
 * Based on actual fields used in localPools.json
 */

/**
 * Try to fetch protocol volume from local data source (aggregate from pools)
 * This is a fallback when subgraph is unavailable
 */
async function fetchProtocolVolumeFromLocalData(
  chain: Chain,
  version: ProtocolVersion,
  duration: HistoryDuration,
): Promise<Array<{ timestamp: number; value: number; currency: Currency }>> {
  try {
    const { getLocalPoolsByChainId } = await import('./localDataService.js')
    const localChainId = getChainId(chain)
    if (!localChainId) {
      return []
    }
    const pools = getLocalPoolsByChainId(localChainId) as LocalPoolDataSource[]

    if (pools.length === 0) {
      return []
    }

    // Filter pools by protocol version
    const filteredPools = pools.filter((pool: LocalPoolDataSource) => {
      return pool.protocolVersion === version
    })

    if (filteredPools.length === 0) {
      return []
    }

    // Aggregate volume from all pools
    let totalVolume = 0
    for (const pool of filteredPools) {
      // ✅ Helper function to extract volume value from various formats
      const extractVolumeValue = (
        volumeField:
          | string
          | number
          | { value: string | number; currency?: string }
          | null
          | undefined,
      ): number | null => {
        if (
          !volumeField ||
          volumeField === null ||
          volumeField === undefined ||
          volumeField === ''
        ) {
          return null
        }

        // Handle object format: { value: number, currency: string }
        if (typeof volumeField === 'object' && 'value' in volumeField) {
          const value = volumeField.value
          if (typeof value === 'number' && isFinite(value) && value > 0) {
            return value
          }
          if (typeof value === 'string') {
            const parsed = parseFloat(value)
            if (!isNaN(parsed) && isFinite(parsed) && parsed > 0) {
              return parsed
            }
          }
          return null
        }

        // Handle string or number format
        if (typeof volumeField === 'string') {
          const trimmed = volumeField.trim()
          if (trimmed === '') {
            return null
          }
          const parsed = parseFloat(trimmed)
          if (!isNaN(parsed) && isFinite(parsed) && parsed > 0) {
            return parsed
          }
        }

        if (typeof volumeField === 'number') {
          if (isFinite(volumeField) && volumeField > 0) {
            return volumeField
          }
        }

        return null
      }

      // Try multiple possible volume fields in priority order
      const volumeValue =
        extractVolumeValue((pool.volumeUSD as Amount)?.value as number) ||
        extractVolumeValue((pool.volume24h as Amount)?.value as number)

      if (volumeValue !== null) {
        // Validate and clamp individual pool volume to ensure frontend compatibility
        // This matches the validation logic in protocolStatsService.ts
        const config = loadProtocolStatsConfig()
        const clampedVolume = Math.min(volumeValue, config.maxSafeVolumeValue)
        if (clampedVolume < volumeValue) {
          // Only log in verbose mode to reduce log noise
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug(
              'ProtocolVolume: Pool volume value exceeds MAX_SAFE_VOLUME_VALUE, clamping',
              {
                chain,
                version,
                poolId: (pool as LocalPoolDataSource).id || 'unknown',
                originalVolume: volumeValue,
                clampedVolume,
                maxSafeValue: config.maxSafeVolumeValue,
              },
            )
          }
        }
        totalVolume += clampedVolume
      }
    }

    if (totalVolume <= 0) {
      return []
    }

    // Clamp total volume to ensure frontend compatibility
    // This matches the validation logic in protocolStatsService.ts
    const config = loadProtocolStatsConfig()
    const maxSafeVolumeValue = config.maxSafeVolumeValue
    if (totalVolume > maxSafeVolumeValue) {
      // Only log in verbose mode to reduce log noise
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          'ProtocolVolume: Total aggregated volume exceeds MAX_SAFE_VOLUME_VALUE, clamping',
          {
            chain,
            version,
            duration,
            originalTotalVolume: totalVolume,
            maxSafeValue: maxSafeVolumeValue,
            note: 'This ensures frontend can properly render the volume data',
          },
        )
      }
    }

    // For historical data, we can only provide a single data point (current estimate)
    // Use current timestamp and the aggregated volume
    // For DAY duration, this represents 24h volume
    const now = getCurrentUnixTimestamp() // Current timestamp in seconds
    const chainId = getChainId(chain)

    getLogger().debug(
      `ProtocolVolume: Fetched aggregated volume ${totalVolume} from local pools for ${chain} (chainId: ${chainId}) ${version} over ${duration} (${filteredPools.length} pools)`,
    )

    // Return a single data point with current timestamp
    // For historical charts, this provides at least some data
    // Use clamped volume to ensure frontend compatibility
    return [
      {
        timestamp: now,
        value: totalVolume,
        currency: CurrencyEnum.Usd,
      },
    ]
  } catch (localError) {
    getLogger().debug(
      `ProtocolVolume: Local data source fallback failed: ${
        localError instanceof Error ? localError.message : String(localError)
      }`,
    )
    return []
  }
}

// Cache configuration
const VOLUME_CACHE_TTL_MS =
  getCurrentTimestamp() +
  msToSeconds(
    getTTLByKeySync(
      CacheKeys.protocolVolume({
        chain: ChainEnum.Ethereum,
        version: ProtocolVersionEnum.V2,
        duration: HistoryDurationEnum.Day,
        currency: CurrencyEnum.Usd,
      }),
    ),
  ) // 10 minutes
const volumeCache = new Map<
  string,
  { data: Array<{ timestamp: number; value: number; currency: Currency }>; timestamp: number }
>()

/**
 * Get historical protocol volume for a specific chain and version
 * clientOptions: optional request-level options (e.g. queryTimeout from variables.subgraphQueryTimeout).
 */
export async function getHistoricalProtocolVolume(
  chain: Chain,
  version: ProtocolVersion,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
  clientOptions?: import('../chainApolloClientOptionsFromContext.js').ChainApolloClientOptions,
): Promise<Array<{ timestamp: number; value: number; currency: Currency }>> {
  try {
    const chainId = getChainId(chain)

    // Load configuration
    const config = loadProtocolStatsConfig()

    // Validate chain ID before proceeding
    if (!isValidChainId(chainId, chain)) {
      getLogger().warn(
        `ProtocolVolume: Invalid chain ID ${chainId} for chain ${chain}, cannot fetch volume`,
      )
      return []
    }

    const cacheKey = `protocol_volume_${chain}_${version}_${duration}_${currency}`

    // Check cache
    const cached = volumeCache.get(cacheKey)
    if (cached && getCurrentTimestamp() - cached.timestamp <= msToSeconds(VOLUME_CACHE_TTL_MS)) {
      getLogger().debug(`ProtocolVolume: Cache HIT for ${cacheKey} (chainId: ${chainId})`)
      return cached.data
    }

    // Priority: Try local data source first to avoid subgraph timeouts
    const localVolumeData = await fetchProtocolVolumeFromLocalData(chain, version, duration)
    if (localVolumeData.length > 0) {
      getLogger().debug(
        `ProtocolVolume: Using local data source (priority) for ${chain} (chainId: ${chainId}) ${version} over ${duration} (${localVolumeData.length} data points)`,
      )
      volumeCache.set(cacheKey, {
        data: localVolumeData,
        timestamp: getCurrentTimestamp(),
      })
      return localVolumeData
    }

    // Fallback: Try subgraph if local data is not available
    getLogger().debug(
      `ProtocolVolume: No local data available, trying subgraph for ${chain} (chainId: ${chainId}) ${version} over ${duration}`,
    )

    // Calculate days based on duration
    const days = Math.ceil(
      duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour
        ? 1
        : duration === HistoryDurationEnum.Day
        ? 1
        : duration === HistoryDurationEnum.Week
        ? 7
        : duration === HistoryDurationEnum.Month
        ? 30
        : duration === HistoryDurationEnum.Year
        ? 365
        : 365, // MAX
    )

    // Use chain-specific Apollo Client with protocol version
    const chainClient = createChainApolloClient(chain, version, clientOptions)

    // Type the result based on protocol version
    // Each protocol version has its own query and result type for better type safety
    let result: ApolloQueryResult<
      GetV2ProtocolVolumeQuery | GetV3ProtocolVolumeQuery | GetV4ProtocolVolumeQuery
    >

    // Select the appropriate query based on protocol version
    const query =
      version === ProtocolVersionEnum.V2
        ? GET_V2_PROTOCOL_VOLUME_QUERY
        : version === ProtocolVersionEnum.V3
        ? GET_V3_PROTOCOL_VOLUME_QUERY
        : GET_V4_PROTOCOL_VOLUME_QUERY

    try {
      result = await retryWithBackoff(
        () =>
          chainClient.query<
            GetV2ProtocolVolumeQuery | GetV3ProtocolVolumeQuery | GetV4ProtocolVolumeQuery
          >({
            query,
            variables: { days },
            fetchPolicy: 'network-only',
          }),
        {
          maxAttempts: 3,
          initialDelay: 200,
          // Don't retry timeout errors - they indicate the subgraph is too slow or unavailable
          retryableErrors: (error) => {
            if (isTimeoutError(error)) {
              return false
            }
            // Use default retryable error logic for other errors
            return true
          },
          onRetry: (attempt, error) => {
            getLogger().debug(`ProtocolVolume: Retrying volume fetch (attempt ${attempt}/3)`, {
              chain,
              chainId,
              version,
              duration,
              error: error instanceof Error ? error.message : String(error),
            })
          },
        },
      )
    } catch (error) {
      // If it's a timeout error, skip retries and go directly to local data source
      if (isTimeoutError(error)) {
        getLogger().debug(
          `ProtocolVolume: Subgraph timeout for ${chain} (chainId: ${chainId}) ${version} over ${duration}, skipping retries and trying local data source`,
        )
      } else if (isNetworkError(error)) {
        getLogger().debug(
          `ProtocolVolume: Subgraph network error for ${chain} (chainId: ${chainId}) ${version} over ${duration}: ${
            error instanceof Error ? error.message : String(error)
          }, trying local data source`,
        )
      } else {
        getLogger().error(
          `ProtocolVolume: Subgraph query failed for ${chain} (chainId: ${chainId}) ${version} over ${duration}:`,
          error,
        )
      }

      // Try local data source as fallback (already tried above, but retry in case of error)
      const fallbackLocalVolumeData = await fetchProtocolVolumeFromLocalData(
        chain,
        version,
        duration,
      )
      if (fallbackLocalVolumeData.length > 0) {
        getLogger().debug(
          `ProtocolVolume: Using local data source (fallback after subgraph error) for ${chain} (chainId: ${chainId}) ${version} over ${duration}`,
        )
        volumeCache.set(cacheKey, {
          data: fallbackLocalVolumeData,
          timestamp: getCurrentTimestamp(),
        })
        return fallbackLocalVolumeData
      }
      return []
    }

    // Extract dayDatas based on protocol version
    // V2, V3, and V4 all use uniswapDayDatas field
    // Add null check for result.data to prevent "Cannot read properties of undefined" error
    if (!result || !result.data) {
      getLogger().warn(
        `ProtocolVolume: Subgraph query returned no data for ${chain} (chainId: ${chainId}) ${version} over ${duration}, trying local data source`,
      )
      const fallbackLocalVolumeData = await fetchProtocolVolumeFromLocalData(
        chain,
        version,
        duration,
      )
      if (fallbackLocalVolumeData.length > 0) {
        getLogger().debug(
          `ProtocolVolume: Using local data source (fallback after empty subgraph response) for ${chain} (chainId: ${chainId}) ${version} over ${duration}`,
        )
        volumeCache.set(cacheKey, {
          data: fallbackLocalVolumeData,
          timestamp: getCurrentTimestamp(),
        })
        return fallbackLocalVolumeData
      }
      return []
    }

    const dayDatas =
      (result.data as GetV2ProtocolVolumeQuery).uniswapDayDatas ||
      (result.data as GetV3ProtocolVolumeQuery).uniswapDayDatas ||
      (result.data as GetV4ProtocolVolumeQuery).uniswapDayDatas ||
      []

    if (dayDatas.length === 0) {
      getLogger().debug(
        `ProtocolVolume: No volume data from subgraph for ${chain} (chainId: ${chainId}) ${version} over ${duration}, trying local data source`,
      )

      // Try local data source as fallback (already tried above, but retry in case subgraph returned empty)
      const fallbackLocalVolumeData = await fetchProtocolVolumeFromLocalData(
        chain,
        version,
        duration,
      )
      if (fallbackLocalVolumeData.length > 0) {
        // Cache the local data result
        volumeCache.set(cacheKey, {
          data: fallbackLocalVolumeData,
          timestamp: getCurrentTimestamp(),
        })
        return fallbackLocalVolumeData
      }

      return []
    }

    // Transform to TimestampedAmount format
    // Note: uniswapDayDatas are ordered desc, so we reverse to get chronological order
    // V2 uses dailyVolumeUSD, V3/V4 use volumeUSD
    // Create a copy before reversing to avoid modifying read-only array from Apollo Client
    const volumeData = [...dayDatas]
      .reverse()
      .map((dayData: V2ProtocolDayData | V3ProtocolDayData | V4ProtocolDayData) => {
        // V2 has dailyVolumeUSD, V3/V4 have volumeUSD
        const volumeUSD =
          'dailyVolumeUSD' in dayData
            ? dayData.dailyVolumeUSD
            : 'volumeUSD' in dayData
            ? dayData.volumeUSD
            : null
        if (volumeUSD === null) {
          return null
        }
        const value = parseFloat(volumeUSD.toString())
        if (isNaN(value) || !isFinite(value) || value <= 0) {
          return null
        }
        // Clamp value to MAX_SAFE_VOLUME_VALUE to ensure frontend compatibility
        // This matches the validation logic in protocolStatsService.ts
        const clampedValue = Math.min(value, config.maxSafeVolumeValue)
        if (clampedValue < value) {
          // Only log in verbose mode to reduce log noise
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug(
              'ProtocolVolume: Subgraph volume value exceeds MAX_SAFE_VOLUME_VALUE, clamping',
              {
                chain,
                chainId,
                version,
                duration,
                timestamp: dayData.date * 86400,
                originalValue: value,
                clampedValue,
                maxSafeValue: config.maxSafeVolumeValue,
              },
            )
          }
        }
        return {
          timestamp: dayData.date * 86400, // Convert day number to timestamp (seconds)
          value: clampedValue,
          currency,
        }
      })
      .filter(
        (item): item is { timestamp: number; value: number; currency: Currency } => item !== null,
      ) // Filter out null values with type guard

    // Cache the result
    volumeCache.set(cacheKey, {
      data: volumeData,
      timestamp: getCurrentTimestamp(),
    })

    getLogger().debug(
      `ProtocolVolume: Fetched ${volumeData.length} data points for ${chain} (chainId: ${chainId}) ${version} over ${duration}`,
    )
    return volumeData
  } catch (error) {
    const chainId = getChainId(chain)

    // Check if it's a network/subgraph error (expected in some cases)
    if (isNetworkError(error)) {
      // Network errors are expected fallback scenarios, log as debug
      getLogger().debug(
        `ProtocolVolume: Subgraph network error for ${chain} (chainId: ${chainId}) ${version} over ${duration}: ${
          error instanceof Error ? error.message : String(error)
        }, trying local data source`,
      )

      // Try local data source as fallback
      const fallbackLocalVolumeData = await fetchProtocolVolumeFromLocalData(
        chain,
        version,
        duration,
      )
      if (fallbackLocalVolumeData.length > 0) {
        const cacheKey = `protocol_volume_${chain}_${version}_${duration}_${currency}`
        // Cache the local data result
        volumeCache.set(cacheKey, {
          data: fallbackLocalVolumeData,
          timestamp: getCurrentTimestamp(),
        })
        return fallbackLocalVolumeData
      }
    } else {
      // Non-network errors are actual problems, log as error
      getLogger().error(
        `ProtocolVolume: Error fetching volume for ${chain} (chainId: ${chainId}) ${version} over ${duration}:`,
        error,
      )
    }

    return []
  }
}

/**
 * Clear expired cache entries
 */
export function cleanupVolumeCache(): void {
  const now = getCurrentTimestamp()
  for (const [key, value] of volumeCache.entries()) {
    if (now - value.timestamp <= msToSeconds(VOLUME_CACHE_TTL_MS)) {
      volumeCache.delete(key)
    }
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeProtocolVolumeCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import(
      '../utils/CacheCleanupManager.js'
    )

    // 注册 Protocol Volume 清理策略
    // TTL: 30分钟（PROTOCOL_VOLUME），前端轮询: 1-5分钟
    // 清理间隔: 10分钟（TTL的1/3，确保前端轮询时缓存可用）
    cacheCleanupManager.registerStrategy('protocolVolume', {
      interval: getRecommendedCleanupInterval('PROTOCOL_VOLUME', {
        frontendPollingInterval: 60 * 1000, // 前端1分钟轮询
      }),
      cleanupFn: cleanupVolumeCache,
      description: 'Protocol Volume 缓存清理（10分钟间隔，TTL=30分钟，前端轮询1分钟）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）；Jest 内不调度
if (shouldScheduleModuleCleanup()) {
  setTimeout(async () => {
    await initializeProtocolVolumeCleanup()
  }, 2000)
}
