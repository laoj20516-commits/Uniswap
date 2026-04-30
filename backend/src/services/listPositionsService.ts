/**
 * List Positions Service
 *
 * Service for fetching and listing user positions across V2, V3, and V4 protocols
 * with pagination, filtering, and caching support.
 *
 * Shared backend implementation:
 * - local data via `graphql/services/localDataService`
 * - subgraph fetch via `graphql/services/listPositionsService.subgraph`
 * - unified caching via `graphql/utils/graphQLcache`
 */

import { getLogger } from '../utils/logger.js'
import { ListPositionsConfig, DEFAULT_LIST_POSITIONS_CONFIG, loadListPositionsConfig } from './config/listPositionsConfig.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getListPositionsTTLMs } from './routeCacheTTL.js'
import type { ListPositionsRequest } from '../types/connectrpc.js'
import { ListPositionsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { Position, ProtocolVersion, PositionStatus } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import { getLocalPoolsByChainId } from '../graphql/services/localDataService.js'
import {
  fetchPositionsFromSubgraph,
  getPositionStatus,
  isPositionHidden,
} from '../graphql/services/listPositionsService.subgraph.js'
import { buildV2PositionProto } from '../graphql/services/positionProtoBuilders.js'
import { resolveTokenDisplayInfo } from '../graphql/services/tokenDisplayResolver.js'

/**
 * Custom error for missing owner address
 * This error should be caught by the route handler and returned as a proper HTTP error response
 */
export class MissingOwnerAddressError extends Error {
  public readonly code = 'INVALID_ARGUMENT'
  public readonly statusCode = 400

  constructor(message: string = 'Owner address is required. Please connect your wallet.') {
    super(message)
    this.name = 'MissingOwnerAddressError'
    // Maintains proper stack trace for where our error was thrown (only available on V8)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, MissingOwnerAddressError)
    }
  }
}

/**
 * Check if an error is a network/subgraph error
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
 */
function isTimeoutError(error: unknown): boolean {
  if (!error) {return false}
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    errorMessage.includes('timeout') ||
    errorMessage.includes('aborted') ||
    errorMessage.includes('The operation was aborted')
  )
}

/**
 * Validate and normalize request parameters
 */
function validateRequest(
  request: Partial<ListPositionsRequest>,
  config: ListPositionsConfig
): {
  owner: string
  chainIds: number[]
  protocolVersions: ProtocolVersion[]
  positionStatuses: PositionStatus[]
  pageSize: number
  pageToken: string
  includeHidden: boolean
} {
  // ListPositionsRequest 与 proto 一致：唯一字段名为 address（proto address = 1）
  const address = request.address ?? ''
  const chainIds = request.chainIds ?? []
  const protocolVersions = request.protocolVersions ?? []
  const positionStatuses = request.positionStatuses ?? []
  const pageSize = Math.min(
    request.pageSize ?? config.defaultPageSize,
    config.maxPageSize
  )
  const pageToken = request.pageToken ?? ''
  const includeHidden = request.includeHidden ?? config.includeHiddenByDefault

  return {
    owner: address,
    chainIds,
    protocolVersions,
    positionStatuses,
    pageSize,
    pageToken,
    includeHidden,
  }
}

/**
 * Fetch positions from local data (primary data source)
 * For V2: Uses local pool data to construct positions
 * For V3/V4: Returns empty array (positions are NFT-based and not stored locally)
 */
async function fetchPositionsFromLocalData(
  owner: string,
  chainIds: number[],
  protocolVersions: ProtocolVersion[],
  positionStatuses: PositionStatus[],
  pageSize: number,
  pageToken: string,
  includeHidden: boolean,
  config: ListPositionsConfig
): Promise<Position[]> {
  const allPositions: Position[] = []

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

  // V3/V4 positions are NFT-based and not stored in local data
  if (queryV3 || queryV4) {
    if (config.enableDetailedLogging) {
      getLogger().debug('ListPositions: V3/V4 positions not available in local data (NFT-based)', {
        owner,
        protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
      })
    }
  }

  // Only V2 positions can be constructed from local pool data
  if (!queryV2) {
    if (config.enableDetailedLogging) {
      getLogger().debug('ListPositions: V2 not requested, skipping local data fetch', {
        owner,
        protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
      })
    }
    return []
  }

  try {
    // Process each chain
    const chainsToProcess = chainIds.length > 0 ? chainIds : [1] // Default to Ethereum if no chainIds specified

    for (const chainId of chainsToProcess) {
      const chain = getChainFromChainId(chainId)
      if (!chain) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPositions: Unsupported chainId for local data', { chainId })
        }
        continue
      }

      // Filter testnets if configured
      if (config.filterTestnets && isTestnetChainId(chainId)) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPositions: Filtering out testnet chain', { chainId, chain })
        }
        continue
      }

      try {
        // Get local pools for this chain
        const localPools = getLocalPoolsByChainId(chainId)

        if (config.enableDetailedLogging) {
          getLogger().debug('ListPositions: Found local pools for chain', {
            chainId,
            chain,
            poolCount: localPools.length,
          })
        }

        // Convert local pools to V2 positions
        // Note: In a real implementation, we would need to check the owner's LP token balance
        // For now, we return all pools as potential positions (the frontend should filter by balance)
        for (const pool of localPools) {
          if (!pool.id || !pool.token0 || !pool.token1) {
            continue
          }

          const token0Display = resolveTokenDisplayInfo(
            pool.token0.address.toLowerCase(),
            pool.token0.symbol,
            pool.token0.name,
            chainId
          )
          const token1Display = resolveTokenDisplayInfo(
            pool.token1.address.toLowerCase(),
            pool.token1.symbol,
            pool.token1.name,
            chainId
          )

          allPositions.push(
            buildV2PositionProto({
              chainId,
              owner,
              pairAddress: pool.id.toLowerCase(),
              pair: {
                id: pool.id.toLowerCase(),
                token0: {
                  id: pool.token0.address.toLowerCase(),
                  symbol: token0Display.symbol,
                  name: token0Display.name,
                  decimals: pool.token0.decimals || 18,
                },
                token1: {
                  id: pool.token1.address.toLowerCase(),
                  symbol: token1Display.symbol,
                  name: token1Display.name,
                  decimals: pool.token1.decimals || 18,
                },
                reserve0: pool.token0Supply || '0',
                reserve1: pool.token1Supply || '0',
                reserveUSD: pool.totalValueLockedUSD?.value ? String(pool.totalValueLockedUSD.value) : '0',
                reserveETH: pool.totalValueLockedETH
                  ? typeof pool.totalValueLockedETH === 'object' && 'value' in pool.totalValueLockedETH
                    ? String(pool.totalValueLockedETH.value)
                    : String(pool.totalValueLockedETH)
                  : '0',
                totalSupply: pool.totalLiquidityAmount?.value
                  ? String(pool.totalLiquidityAmount.value)
                  : typeof pool.totalLiquidity === 'string'
                    ? pool.totalLiquidity
                    : '0',
                createdAtTimestamp: pool.createdAtTimestamp ? String(pool.createdAtTimestamp) : undefined,
                createdAtBlockNumber: pool.createdAtBlockNumber ? String(pool.createdAtBlockNumber) : undefined,
              },
            })
          )
        }
      } catch (error) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPositions: Local data fetch error for chain', {
            chainId,
            chain,
            owner,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    }
  } catch (error) {
    if (config.enableDetailedLogging) {
      getLogger().debug('ListPositions: Local data fetch error', {
        owner,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  // Filter by positionStatuses if specified
  let filteredPositions = allPositions
  if (positionStatuses.length > 0) {
    filteredPositions = allPositions.filter((position) => {
      const status = getPositionStatus(position)
      return positionStatuses.includes(status)
    })

    if (config.enableDetailedLogging) {
      getLogger().debug('ListPositions: Filtered local positions by status', {
        totalPositions: allPositions.length,
        filteredPositions: filteredPositions.length,
        requestedStatuses: positionStatuses.map((s) => PositionStatus[s]),
      })
    }
  }

  // Filter hidden positions if includeHidden is false
  if (!includeHidden) {
    const beforeHiddenFilter = filteredPositions.length
    filteredPositions = filteredPositions.filter((position) => !isPositionHidden(position))

    if (config.enableDetailedLogging && beforeHiddenFilter !== filteredPositions.length) {
      getLogger().debug('ListPositions: Filtered out hidden positions from local data', {
        beforeFilter: beforeHiddenFilter,
        afterFilter: filteredPositions.length,
        hiddenCount: beforeHiddenFilter - filteredPositions.length,
        includeHidden,
      })
    }
  }

  // Apply pagination
  const paginatedPositions = filteredPositions.slice(skip, skip + pageSize)

  if (config.enableDetailedLogging) {
    getLogger().debug('ListPositions: Fetched positions from local data', {
      owner,
      chainIds,
      protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
      totalPositions: allPositions.length,
      filteredPositions: filteredPositions.length,
      paginatedPositions: paginatedPositions.length,
      pageSize,
      skip,
      hasNextPage: filteredPositions.length > skip + pageSize,
    })
  }

  return paginatedPositions
}

/**
 * Get list of positions
 *
 * @param request ListPositionsRequest
 * @param config Optional configuration (uses default if not provided)
 * @returns ListPositionsResponse
 */
export async function getListPositions(
  request: Partial<ListPositionsRequest>,
  config?: Partial<ListPositionsConfig>,
  clientOptions?: import('../graphql/chainApolloClientOptionsFromContext.js').ChainApolloClientOptions
): Promise<ListPositionsResponse> {
  const t0 = Date.now()
  try {
    // Load configuration
    const fullConfig = config
      ? { ...DEFAULT_LIST_POSITIONS_CONFIG, ...config }
      : loadListPositionsConfig()

    // Validate and normalize request
    const {
      owner,
      chainIds,
      protocolVersions,
      positionStatuses,
      pageSize,
      pageToken,
      includeHidden,
    } = validateRequest(request, fullConfig)
    const tValidated = Date.now()

    // When owner/address missing (e.g. frontend fires request before wallet connected), return empty
    if (!owner || owner === '') {
      getLogger().debug('getListPositions: No owner address provided, returning empty positions', {
        requestKeys: Object.keys(request),
      })
      return new ListPositionsResponse({ positions: [], nextPageToken: '' })
    }

    // Build cache key
    const cacheKey = CacheKeys.listPositions({
      owner,
      chainIds: chainIds.length > 0 ? chainIds : undefined,
      protocolVersions: protocolVersions.length > 0 ? protocolVersions : undefined,
      positionStatuses: positionStatuses.length > 0 ? positionStatuses : undefined,
      pageSize,
      pageToken,
      includeHidden,
    })

    // Check cache
    if (fullConfig.enableCache) {
      const cached = getCached<ListPositionsResponse>(cacheKey)
      if (cached) {
        if (fullConfig.enableDetailedLogging) {
          getLogger().debug('getListPositions: Cache HIT', { cacheKey, owner })
        }
        getLogger().info('getListPositions: timing breakdown (cache hit)', {
          owner,
          totalMs: Date.now() - t0,
          validateMs: tValidated - t0,
          cacheLookupMs: Date.now() - tValidated,
          returnedCount: cached.positions.length,
        })
        return cached
      }
    }

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('getListPositions: Cache MISS, fetching positions', {
        cacheKey,
        owner,
        chainIds,
        protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
        positionStatuses: positionStatuses.map((s) => PositionStatus[s]),
        pageSize,
        pageToken,
        includeHidden,
      })
    }

    // 1) Local-first: always try local data first
    let positions: Position[] = []
    let source: 'local' | 'subgraph' | 'empty' = 'empty'
    const tBeforeLocal = Date.now()
      try {
      positions = await fetchPositionsFromLocalData(
            owner,
            chainIds,
            protocolVersions,
            positionStatuses,
            pageSize,
            pageToken,
            includeHidden,
            fullConfig
            )
      const tAfterLocal = Date.now()

      if (fullConfig.enableDetailedLogging && positions.length > 0) {
        getLogger().debug('getListPositions: Fetched positions from local data', {
              owner,
              count: positions.length,
            })
          }
      if (positions.length > 0) {
        source = 'local'
      }
      getLogger().info('getListPositions: stage timing', {
        owner,
        stage: 'localData',
        elapsedMs: tAfterLocal - tBeforeLocal,
        count: positions.length,
      })
    } catch (localError) {
      getLogger().error('getListPositions: Local data fetch failed', {
            owner,
        error: localError,
      })
    }

    // 2) If local returns empty and useSubgraph is enabled, fallback to subgraph
    if (positions.length === 0 && fullConfig.useSubgraph) {
      const tBeforeSubgraph = Date.now()
      try {
        positions = await Promise.race([
          fetchPositionsFromSubgraph(
              owner,
              chainIds,
              protocolVersions,
              positionStatuses,
              pageSize,
              pageToken,
              includeHidden,
              fullConfig,
              clientOptions
          ),
          new Promise<Position[]>((_, reject) =>
            setTimeout(
              () => reject(new Error('Subgraph query timeout')),
              fullConfig.subgraphTimeout
            )
          ),
        ])
        const tAfterSubgraph = Date.now()
        if (positions.length > 0) {
          source = 'subgraph'
        }

            if (fullConfig.enableDetailedLogging && positions.length > 0) {
          getLogger().debug('getListPositions: Fetched positions from subgraph (fallback)', {
                owner,
                count: positions.length,
              })
            }
        getLogger().info('getListPositions: stage timing', {
          owner,
          stage: 'subgraphFallback',
          elapsedMs: tAfterSubgraph - tBeforeSubgraph,
          count: positions.length,
          timeoutMs: fullConfig.subgraphTimeout,
        })
      } catch (error) {
        getLogger().info('getListPositions: stage timing', {
          owner,
          stage: 'subgraphFallback',
          elapsedMs: Date.now() - tBeforeSubgraph,
          count: 0,
          timeoutMs: fullConfig.subgraphTimeout,
          failed: true,
        })
        if (isTimeoutError(error)) {
          getLogger().debug('getListPositions: Subgraph timeout', {
              owner,
            timeout: fullConfig.subgraphTimeout,
          })
        } else if (isNetworkError(error)) {
          getLogger().debug('getListPositions: Subgraph network error', {
          owner,
            error: error instanceof Error ? error.message : String(error),
          })
        } else {
          getLogger().error('getListPositions: Subgraph error', {
          owner,
            error,
        })
        }
      }
    }

    // Limit positions per chain if configured
    if (fullConfig.maxPositionsPerChain > 0 && chainIds.length > 0) {
      const positionsByChain = new Map<number, Position[]>()
      for (const position of positions) {
        const chainId = position.chainId || 0
        if (!positionsByChain.has(chainId)) {
          positionsByChain.set(chainId, [])
        }
        const chainPositions = positionsByChain.get(chainId)!
        if (chainPositions.length < fullConfig.maxPositionsPerChain) {
          chainPositions.push(position)
        }
      }
      positions = Array.from(positionsByChain.values()).flat()
    }

    // Pagination token: `page_<ignored>_<skip>` — local/subgraph paths only use the last numeric segment as skip.
    // Stable middle segment (0) keeps Connect fixture snapshots repeatable (see connectRestFixtures manifest page-2 ListPositions).
    let nextPageToken = ''
    if (positions.length >= pageSize) {
      let currentSkip = 0
      if (pageToken) {
        const match = pageToken.match(/page_(\d+)_(\d+)/)
        if (match) {
          currentSkip = parseInt(match[2], 10)
        }
      }
      const nextSkip = currentSkip + positions.length
      nextPageToken = `page_0_${nextSkip}`
    }

    const tBeforeBuildResponse = Date.now()
    const response = new ListPositionsResponse({
      positions,
      nextPageToken,
    })
    const tBuiltResponse = Date.now()

    // Cache response
    if (fullConfig.enableCache) {
      setCached(cacheKey, response, getListPositionsTTLMs())
    }
    const tAfterCacheWrite = Date.now()

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('getListPositions: Returning positions', {
        owner,
        count: positions.length,
        hasNextPage: response.nextPageToken !== '',
      })
    }
    getLogger().info('getListPositions: timing breakdown', {
      owner,
      source,
      totalMs: tAfterCacheWrite - t0,
      validateMs: tValidated - t0,
      fetchMs: tBeforeBuildResponse - tValidated,
      responseBuildMs: tBuiltResponse - tBeforeBuildResponse,
      cacheWriteMs: tAfterCacheWrite - tBuiltResponse,
      returnedCount: response.positions.length,
      hasNextPage: response.nextPageToken !== '',
    })

    return response
  } catch (error) {
    getLogger().error('Error in getListPositions:', error)
    // Return empty response on error
    return new ListPositionsResponse({
      positions: [],
      nextPageToken: '',
    })
  }
}

/**
 * Clear expired LIST_POSITIONS cache entries from unified cache (graphQLcache).
 * Keys are cleared when age >= TTL (LIST_POSITIONS_CACHE_TTL, default 2min).
 */
export function cleanupListPositionsCache(): void {
  const cleared = cleanupByCacheType('LIST_POSITIONS')
  const effectiveConfig = loadListPositionsConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    getLogger().debug('ListPositions: Cleaned expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeListPositionsCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    // 注册 List Positions 清理策略
    // TTL: 2分钟（LIST_POSITIONS），前端轮询: 很少直接轮询，主要通过查询触发
    // 清理间隔: 1分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('listPositions', {
      interval: getRecommendedCleanupInterval('LIST_POSITIONS', {
        frontendPollingInterval: 60 * 1000, // 前端1分钟轮询（如果使用）
      }),
      cleanupFn: cleanupListPositionsCache,
      description: 'List Positions 缓存清理（1分钟间隔，TTL=2分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）
if (typeof setInterval !== 'undefined') {
  setTimeout(async () => {
    await initializeListPositionsCleanup()
  }, 2000)
}

