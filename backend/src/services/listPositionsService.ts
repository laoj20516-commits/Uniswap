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
import { withRpcOperationTimeout } from '../utils/rpcOperationTimeout.js'
import { shouldScheduleModuleCleanup } from '../utils/shouldScheduleModuleCleanup.js'
import { ListPositionsConfig, DEFAULT_LIST_POSITIONS_CONFIG, loadListPositionsConfig } from './config/listPositionsConfig.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getListPositionsTTLMs } from './routeCacheTTL.js'
import type { ListPositionsRequest } from '../types/connectrpc.js'
import { ListPositionsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { Position, ProtocolVersion, PositionStatus } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { normalizePoolsProtocolVersions } from './poolsProtocolVersion.js'
import { fetchPositionsFromSubgraph } from '../graphql/services/listPositionsService.subgraph.js'
import { fetchV4PositionsFromPositionManager } from './listPositionsService.v4PositionManager.js'
import {
  resolveListPositionsSubgraphTimeoutMs,
  shouldUseSubgraphForListPositions,
} from './positionsDataSourcePolicy.js'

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
  const protocolVersions = normalizePoolsProtocolVersions(request.protocolVersions)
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
 * Local pool JSON has pool metadata only — not owner LP balances / NFT holdings.
 * Fabricating a V2 Position for every local pool (50k+ on mainnet) sync-blocked the
 * Node event loop after Create (ListPositions from /positions), so `/health` timed out.
 * Return empty and let subgraph / on-chain paths supply real owner positions.
 */
async function fetchPositionsFromLocalData(
  owner: string,
  chainIds: number[],
  protocolVersions: ProtocolVersion[],
  _positionStatuses: PositionStatus[],
  _pageSize: number,
  _pageToken: string,
  _includeHidden: boolean,
  config: ListPositionsConfig
): Promise<Position[]> {
  if (config.enableDetailedLogging) {
    getLogger().debug('ListPositions: local pools are not owner positions; deferring to subgraph', {
      owner,
      chainIds,
      protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
    })
  }
  return []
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
    let source: 'local' | 'subgraph' | 'positionManager' | 'empty' = 'empty'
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

    // 2) Indexed subgraph (skipped on Anvil exclusive; fail-fast ceiling otherwise)
    const useSubgraph = shouldUseSubgraphForListPositions(fullConfig.useSubgraph)
    const subgraphTimeoutMs = resolveListPositionsSubgraphTimeoutMs(fullConfig.subgraphTimeout)
    if (positions.length === 0 && useSubgraph && subgraphTimeoutMs > 0) {
      const tBeforeSubgraph = Date.now()
      try {
        positions = await withRpcOperationTimeout(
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
          subgraphTimeoutMs,
          'ListPositions subgraph query',
        )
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
          timeoutMs: subgraphTimeoutMs,
        })
      } catch (error) {
        getLogger().info('getListPositions: stage timing', {
          owner,
          stage: 'subgraphFallback',
          elapsedMs: Date.now() - tBeforeSubgraph,
          count: 0,
          timeoutMs: subgraphTimeoutMs,
          failed: true,
        })
        if (isTimeoutError(error)) {
          getLogger().debug('getListPositions: Subgraph timeout', {
              owner,
            timeout: subgraphTimeoutMs,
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
    } else if (positions.length === 0 && fullConfig.useSubgraph && (!useSubgraph || subgraphTimeoutMs <= 0)) {
      getLogger().info('getListPositions: stage timing', {
        owner,
        stage: 'subgraphSkipped',
        elapsedMs: 0,
        count: 0,
        timeoutMs: subgraphTimeoutMs,
        reason: 'indexed_lookups_disabled_or_zero_budget',
      })
    }

    // 3) On-chain V4 PositionManager — Anvil / brand-new mints are not in The Graph yet
    if (positions.length === 0) {
      const tBeforePm = Date.now()
      try {
        positions = await fetchV4PositionsFromPositionManager({
          owner,
          chainIds,
          protocolVersions,
          pageSize,
          pageToken,
        })
        if (positions.length > 0) {
          source = 'positionManager'
        }
        getLogger().info('getListPositions: stage timing', {
          owner,
          stage: 'v4PositionManager',
          elapsedMs: Date.now() - tBeforePm,
          count: positions.length,
        })
      } catch (pmError) {
        getLogger().debug('getListPositions: V4 PositionManager fallback failed', {
          owner,
          elapsedMs: Date.now() - tBeforePm,
          error: pmError instanceof Error ? pmError.message : String(pmError),
        })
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

    // Cache non-empty responses only — empty owner lists poison post-Create /positions for TTL
    if (fullConfig.enableCache && positions.length > 0) {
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

// 延迟初始化（在模块加载后初始化）；Jest 内不调度
if (shouldScheduleModuleCleanup()) {
  setTimeout(async () => {
    await initializeListPositionsCleanup()
  }, 2000)
}

