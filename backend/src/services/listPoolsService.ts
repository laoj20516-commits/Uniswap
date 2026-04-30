/**
 * List Pools Service
 *
 * Service for fetching and listing pools across V2, V3, and V4 protocols
 * with pagination, filtering, and caching support.
 *
 * Shared backend implementation:
 * - local data via `graphql/services/localDataService`
 * - subgraph fallback via `graphql/services/listPoolsService.subgraph`
 * - unified caching via `graphql/utils/graphQLcache`
 */

import { getLogger } from '../utils/logger.js'
import { ListPoolsConfig, DEFAULT_LIST_POOLS_CONFIG, loadListPoolsConfig } from './config/listPoolsConfig.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached, hasCached } from '../graphql/utils/graphQLcache.js'
import { getListPoolsTTLMs } from './routeCacheTTL.js'
import type { ListPoolsRequest } from '../types/connectrpc.js'
import { ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { Pair, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import { getLocalPoolsByChainId, getLocalPoolsForTokenPair } from '../graphql/services/localDataService.js'
import { fetchPoolsFromSubgraph } from '../graphql/services/listPoolsService.subgraph.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import { generateTimestamp } from './time-helpers/index.js'
import { shouldKeepLocalPoolByQualityGate } from './poolQualityGate.js'



/**
 * Extract numeric value from various formats
 * ✅ 确保不会返回 NaN，避免前端 BigInt 转换错误
 */
function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  if (typeof value === 'number') {
    // ✅ 检查 NaN 和 Infinity，避免返回无效值
    if (isNaN(value) || !isFinite(value)) {
      return '0'
    }
    return value.toString()
  }
  if (typeof value === 'string') {
    // ✅ 验证字符串是否为有效数字，避免返回 "NaN" 字符串
    const numValue = parseFloat(value)
    if (isNaN(numValue) || !isFinite(numValue)) {
      return '0'
    }
    return value
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return '0'
}

/**
 * Convert feeTier to integer string (for BigInt compatibility)
 * ✅ 确保 feeTier 返回整数（如 3000），而不是浮点数（如 0.0003）
 * 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
 * Percent 构造函数需要整数（BigInt），不能是浮点数
 */
function convertFeeTierToIntegerString(feeTier: string | number | null | undefined): string | undefined {
  if (feeTier === null || feeTier === undefined) {
    return undefined
  }

  const feeTierValue = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))

  // ✅ 检查 NaN 和 Infinity
  if (isNaN(feeTierValue) || !isFinite(feeTierValue)) {
    return undefined
  }

  // ✅ 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
  // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
  if (feeTierValue < 1) {
    const result = feeTierValue * 10000
    return isNaN(result) || !isFinite(result) ? undefined : String(Math.round(result))
  } else {
    return String(Math.round(feeTierValue))
  }
}

/**
 * Validate and normalize request parameters
 * 与 proto ListPoolsRequest 一致：chainId（单数）, token0, token1, protocolVersions, pageSize, pageToken
 */
function validateRequest(
  request: Partial<ListPoolsRequest>,
  config: ListPoolsConfig
): {
  token0: string | undefined
  token1: string | undefined
  chainIds: number[]
  protocolVersions: ProtocolVersion[]
  pageSize: number
  pageToken: string
} {
  const token0 = request.token0
  const token1 = request.token1
  const chainIds = request.chainId !== undefined ? [request.chainId] : []
  const protocolVersions = request.protocolVersions ?? []
  const pageSize = Math.min(
    request.pageSize ?? config.defaultPageSize,
    config.maxPageSize
  )
  const pageToken = request.pageToken ?? ''

  return {
    token0,
    token1,
    chainIds,
    protocolVersions,
    pageSize,
    pageToken,
  }
}

/**
 * Convert local pool data to Pair protobuf
 */
function convertLocalPoolToPool(
  pool: LocalPoolDataSource,
  chainId: number,
  config: ListPoolsConfig
): Pair | null {
  try {
    // Validate chainId consistency for data integrity
    if (pool.chainId !== undefined && pool.chainId !== chainId) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ListPools: chainId mismatch between request and pool data', {
          poolId: pool.id,
          requestedChainId: chainId,
          poolChainId: pool.chainId,
        })
      }
    }

    if (!pool.token0 || !pool.token1) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ListPools: Local pool missing token0 or token1', {
          poolId: pool.id,
          chainId,
        })
      }
      return null
    }

    const poolProtobuf = new Pair()
    const poolAny = poolProtobuf as unknown as Record<string, unknown>

    // Set basic fields
    poolAny.chainId = chainId
    poolAny.protocolVersion = pool.protocolVersion === 'V2' ? ProtocolVersion.V2 :
                               pool.protocolVersion === 'V3' ? ProtocolVersion.V3 :
                               pool.protocolVersion === 'V4' ? ProtocolVersion.V4 :
                               ProtocolVersion.V2
    poolAny.address = pool.address?.toLowerCase() || pool.id.toLowerCase()
    poolAny.token0 = pool.token0.address.toLowerCase()
    poolAny.token1 = pool.token1.address.toLowerCase()
    poolAny.reserve0 = extractNumericValue(pool.token0Supply)
    poolAny.reserve1 = extractNumericValue(pool.token1Supply)
    poolAny.reserveUSD = extractNumericValue(pool.totalValueLockedUSD || pool.totalLiquidity)
    // ✅ 确保 feeTier 返回整数字符串，避免前端 BigInt 转换错误
    poolAny.feeTier = convertFeeTierToIntegerString(pool.feeTier)

    if (config.enableDetailedLogging) {
      getLogger().debug('ListPools: Converted local pool to Pool', {
        chainId,
        poolId: pool.id,
        protocolVersion: pool.protocolVersion,
        token0: pool.token0.address,
        token1: pool.token1.address,
      })
    }

    return poolProtobuf
  } catch (error) {
    getLogger().error('ListPools: Error converting local pool to Pool', {
      error: error instanceof Error ? error.message : String(error),
      poolId: pool.id,
      chainId,
      poolChainId: pool.chainId,
    })
    return null
  }
}

/**
 * Fetch pools from local data (primary data source)
 */
async function fetchPoolsFromLocalData(
  token0: string | undefined,
  token1: string | undefined,
  chainIds: number[],
  protocolVersions: ProtocolVersion[],
  pageSize: number,
  pageToken: string,
  config: ListPoolsConfig
): Promise<Pair[]> {
  const allPools: Pair[] = []

  // Parse pageToken for pagination
  let skip = 0
  if (pageToken) {
    const match = pageToken.match(/page_(\d+)_(\d+)/)
    if (match) {
      skip = parseInt(match[2], 10)
    }
  }

  // Determine which protocol versions to query
  const queryV2 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V2)
  const queryV3 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V3)
  const queryV4 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V4)

  try {
    // Process each chain
    const chainsToProcess = chainIds.length > 0 ? chainIds : [1] // Default to Ethereum if no chainIds specified

    for (const chainId of chainsToProcess) {
      const chain = getChainFromChainId(chainId)
      if (!chain) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPools: Unsupported chainId for local data', { chainId })
        }
        continue
      }

      // Filter testnets if configured
      if (config.filterTestnets && isTestnetChainId(chainId)) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPools: Filtering out testnet chain', { chainId, chain })
        }
        continue
      }

      try {
        let localPools: LocalPoolDataSource[] = []

        if (token0 && token1) {
          // Get pools for token pair
          localPools = getLocalPoolsForTokenPair(chainId, token0.toLowerCase(), token1.toLowerCase())
        } else {
          // Get all pools for chain
          localPools = getLocalPoolsByChainId(chainId)
        }

        if (config.enableDetailedLogging) {
          getLogger().debug('ListPools: Found local pools for chain', {
            chainId,
            chain,
            poolCount: localPools.length,
            token0,
            token1,
          })
        }

        // Filter by protocol version and convert to protobuf
        for (const pool of localPools) {
          if (!pool.id || !pool.token0 || !pool.token1) {
            continue
          }
          if (!shouldKeepLocalPoolByQualityGate(pool, config)) {
            continue
          }

          // Filter by protocol version
          const poolProtocolVersion = pool.protocolVersion === 'V2' ? ProtocolVersion.V2 :
                                      pool.protocolVersion === 'V3' ? ProtocolVersion.V3 :
                                      pool.protocolVersion === 'V4' ? ProtocolVersion.V4 :
                                      ProtocolVersion.V2

          if ((queryV2 && poolProtocolVersion === ProtocolVersion.V2) ||
              (queryV3 && poolProtocolVersion === ProtocolVersion.V3) ||
              (queryV4 && poolProtocolVersion === ProtocolVersion.V4)) {
            const poolProtobuf = convertLocalPoolToPool(pool, chainId, config)
            if (poolProtobuf) {
              allPools.push(poolProtobuf)
            }
          }
        }
      } catch (error) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPools: Local data fetch error for chain', {
            chainId,
            chain,
            token0,
            token1,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    }
  } catch (error) {
    if (config.enableDetailedLogging) {
      getLogger().debug('ListPools: Local data fetch error', {
        token0,
        token1,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  // Apply pagination
  const paginatedPools = allPools.slice(skip, skip + pageSize)

  if (config.enableDetailedLogging) {
    getLogger().debug('ListPools: Fetched pools from local data', {
      token0,
      token1,
      chainIds,
      protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
      totalPools: allPools.length,
      paginatedPools: paginatedPools.length,
      pageSize,
      skip,
      hasNextPage: allPools.length > skip + pageSize,
    })
  }

  return paginatedPools
}

/**
 * Get list of pools
 *
 * @param request ListPoolsRequest
 * @param config Optional configuration (uses default if not provided)
 * @returns ListPoolsResponse
 */
export async function getListPools(
  request: Partial<ListPoolsRequest>,
  config?: Partial<ListPoolsConfig>
): Promise<ListPoolsResponse> {
  try {
    // Load configuration
    const fullConfig = config
      ? { ...DEFAULT_LIST_POOLS_CONFIG, ...config }
      : loadListPoolsConfig()

    // Validate and normalize request
    const {
      token0,
      token1,
      chainIds,
      protocolVersions,
      pageSize,
      pageToken,
    } = validateRequest(request, fullConfig)

    // Build cache key
    const cacheKey = CacheKeys.listPools({
      token0,
      token1,
      chainIds: chainIds.length > 0 ? chainIds : undefined,
      protocolVersions: protocolVersions.length > 0 ? protocolVersions : undefined,
      pageSize,
      pageToken,
    })

    // Check cache
    if (fullConfig.enableCache) {
      // ✅ 使用 hasCached 区分缓存未命中和缓存了 null 值的情况
      // Use hasCached to distinguish between cache miss and cached null value
      if (hasCached(cacheKey)) {
        const cached = getCached<ListPoolsResponse>(cacheKey)
        // cached can be null if it was cached as null (negative cache)
        if (cached !== null && cached !== undefined) {
          if (fullConfig.enableDetailedLogging) {
            getLogger().debug('getListPools: Cache HIT', { cacheKey, token0, token1 })
          }
          return cached
        } else {
          // Cached null value (should not happen, but handle defensively)
          if (fullConfig.enableDetailedLogging) {
            getLogger().debug('getListPools: Cached null value detected, fetching fresh data', { cacheKey, token0, token1 })
          }
          // Continue to fetch fresh data instead of returning null
        }
      }
    }

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('getListPools: Cache MISS, fetching pools', {
        cacheKey,
        token0,
        token1,
        chainIds,
        protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
        pageSize,
        pageToken,
      })
    }

    // 1) 统一优先从本地获取数据（getLocalPoolsByChainId / getLocalPoolsForTokenPair）
    let pools: Pair[] = await fetchPoolsFromLocalData(
      token0,
      token1,
      chainIds,
      protocolVersions,
      pageSize,
      pageToken,
      fullConfig
    )

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('getListPools: Fetched pools from local data', {
        token0,
        token1,
        chainIds,
        poolCount: pools.length,
      })
    }

    // 2) 本地无数据且启用 subgraph 时，从外部 Subgraph 回退（listPoolsService.subgraph.ts）
    if (pools.length === 0 && fullConfig.useSubgraph) {
      try {
        pools = await Promise.race([
          fetchPoolsFromSubgraph(
            token0,
            token1,
            chainIds,
            protocolVersions,
            pageSize,
            pageToken,
            fullConfig,
            undefined
          ),
          new Promise<Pair[]>((_, reject) =>
            setTimeout(
              () => reject(new Error('Subgraph query timeout')),
              fullConfig.subgraphTimeout
            )
          ),
        ])
        if (pools.length > 0 && fullConfig.enableDetailedLogging) {
          getLogger().debug('getListPools: Fetched pools from subgraph (fallback)', {
            token0,
            token1,
            chainIds,
            poolCount: pools.length,
          })
        }
      } catch (error) {
        if (fullConfig.enableDetailedLogging) {
          getLogger().debug('getListPools: Subgraph fallback failed', {
            token0,
            token1,
            error: error instanceof Error ? error.message : String(error),
          })
        }
        // Keep pools as [] from local
      }
    }

    // Limit pools per chain if configured
    if (fullConfig.maxPoolsPerChain > 0 && chainIds.length > 0) {
      const poolsByChain = new Map<number, Pair[]>()
      for (const pool of pools) {
        const poolAny = pool as unknown as Record<string, unknown>
        const chainId = poolAny.chainId as number || 0
        if (!poolsByChain.has(chainId)) {
          poolsByChain.set(chainId, [])
        }
        const chainPools = poolsByChain.get(chainId)!
        if (chainPools.length < fullConfig.maxPoolsPerChain) {
          chainPools.push(pool)
        }
      }
      pools = Array.from(poolsByChain.values()).flat()
    }

    // Create response with proper pagination token
    // Format: page_<timestamp>_<nextSkip>
    let nextPageToken = ''
    if (pools.length >= pageSize) {
      // Parse current pageToken to get skip
      let currentSkip = 0
      if (pageToken) {
        const match = pageToken.match(/page_(\d+)_(\d+)/)
        if (match) {
          currentSkip = parseInt(match[2], 10)
        }
      }
      const nextSkip = currentSkip + pools.length
      nextPageToken = `page_${generateTimestamp('unix')}_${nextSkip}`
    }

    const response = new ListPoolsResponse()
    const responseAny = response as unknown as Record<string, unknown>

    // Set pools array on response
    // Note: ListPoolsResponse may have a pools field or use a different structure
    // Adjust based on actual protobuf definition
    responseAny.pools = pools
    responseAny.nextPageToken = nextPageToken

    // Cache response
    if (fullConfig.enableCache) {
      setCached(cacheKey, response, getListPoolsTTLMs())
    }

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('getListPools: Returning pools', {
        token0,
        token1,
        chainIds,
        protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
        poolCount: pools.length,
        hasNextPage: nextPageToken !== '',
      })
    }

    return response
  } catch (error) {
    getLogger().error('Error in getListPools:', error)
    // Return empty response on error
    const response = new ListPoolsResponse()
    const responseAny = response as unknown as Record<string, unknown>
    responseAny.pools = []
    responseAny.nextPageToken = ''
    return response
  }
}

/**
 * Clear expired LIST_POOLS cache entries from unified cache (graphQLcache).
 * Keys are cleared when age >= TTL (LIST_POOLS_CACHE_TTL, default 2min).
 */
export function cleanupListPoolsCache(): void {
  const cleared = cleanupByCacheType('LIST_POOLS')
  const effectiveConfig = loadListPoolsConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    getLogger().debug('ListPools: Cleaned expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeListPoolsCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    // 注册 List Pools 清理策略
    // TTL: 2分钟（LIST_POOLS），前端轮询: 很少直接轮询，主要通过查询触发
    // 清理间隔: 1分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('listPools', {
      interval: getRecommendedCleanupInterval('LIST_POOLS', {
        frontendPollingInterval: 60 * 1000, // 前端1分钟轮询（如果使用）
      }),
      cleanupFn: cleanupListPoolsCache,
      description: 'List Pools 缓存清理（1分钟间隔，TTL=2分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）
if (typeof setInterval !== 'undefined') {
  setTimeout(async () => {
    await initializeListPoolsCleanup()
  }, 2000)
}

