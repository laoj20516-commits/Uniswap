/**
 * List Pools Service
 *
 * Service for fetching and listing pools across V2, V3, and V4 protocols
 * with pagination, filtering, and caching support.
 *
 * Shared backend implementation:
 * - local data via `graphql/services/localDataService`
 * - subgraph fallback via `graphql/services/listPoolsService.subgraph`
 * - V4 StateView on-chain discovery when pair + fee are known (Create/LP ListPools path)
 * - unified caching via `graphql/utils/graphQLcache`
 */

import { getLogger } from '../utils/logger.js'
import { withRpcOperationTimeout } from '../utils/rpcOperationTimeout.js'
import { shouldScheduleModuleCleanup } from '../utils/shouldScheduleModuleCleanup.js'
import { ListPoolsConfig, DEFAULT_LIST_POOLS_CONFIG, loadListPoolsConfig } from './config/listPoolsConfig.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached, hasCached } from '../graphql/utils/graphQLcache.js'
import { getListPoolsTTLMs } from './routeCacheTTL.js'
import type { ListPoolsRequest } from '../types/connectrpc.js'
import { ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { Pool, ProtocolVersion, Hook } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import { getLocalPoolsByChainId, getLocalPoolsForTokenPair } from '../graphql/services/localDataService.js'
import { fetchPoolsFromSubgraph } from '../graphql/services/listPoolsService.subgraph.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import { generateTimestamp } from './time-helpers/index.js'
import { shouldKeepLocalPoolByQualityGate } from './poolQualityGate.js'
import {
  deriveV3SqrtRatioX96FromLocalPoolData,
  getTickAtSqrtRatioX96Safe,
} from './quoteService.calculations.js'
import { resolveV4TickSpacingFromPoolId } from './v4PoolKeyUtils.js'
import { resolveV3TickSpacingFromFee } from './v3TickSpacing.js'
import { fetchV4PoolFromStateViewForListPools } from './listPoolsService.v4StateView.js'
import { normalizePoolsProtocolVersions } from './poolsProtocolVersion.js'

/**
 * Extract numeric value from various formats
 * ✅ 确保不会返回 NaN，避免前端 BigInt 转换错误
 */
function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  if (typeof value === 'number') {
    if (isNaN(value) || !isFinite(value)) {
      return '0'
    }
    return value.toString()
  }
  if (typeof value === 'string') {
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

function convertFeeTierToFeeBips(feeTier: string | number | null | undefined): number {
  if (feeTier === null || feeTier === undefined) {
    return 0
  }
  const feeTierValue = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (isNaN(feeTierValue) || !isFinite(feeTierValue)) {
    return 0
  }
  const bips =
    feeTierValue < 1 ? Math.round(feeTierValue * 10000) : Math.round(feeTierValue)
  if (bips < 0 || bips > 0xffffffff) {
    return 0
  }
  return bips
}

function parseTick(value: unknown): number {
  if (value === null || value === undefined) {
    return 0
  }
  const n = typeof value === 'number' ? value : parseInt(String(value), 10)
  if (isNaN(n) || !isFinite(n)) {
    return 0
  }
  const clamped = Math.max(-0x80000000, Math.min(0x7fffffff, n))
  return clamped | 0
}

function localVersionToProto(v: LocalPoolDataSource['protocolVersion']): ProtocolVersion {
  if (v === 'V3') {
    return ProtocolVersion.V3
  }
  if (v === 'V4') {
    return ProtocolVersion.V4
  }
  return ProtocolVersion.V2
}

/**
 * Validate and normalize request parameters
 * 与 proto ListPoolsRequest 一致：chainId, token0, token1, protocolVersions, fee, hooks, tickSpacing, pageSize, pageToken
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
  fee: number | undefined
  hooks: string | undefined
  tickSpacing: number | undefined
} {
  const token0 = request.token0
  const token1 = request.token1
  const chainIds = request.chainId !== undefined ? [request.chainId] : []
  // Connect JSON sends PROTOCOL_VERSION_V4 strings; coerce to numeric ProtocolVersion for .includes checks.
  const protocolVersions = normalizePoolsProtocolVersions(request.protocolVersions)
  const pageSize = Math.min(
    request.pageSize ?? config.defaultPageSize,
    config.maxPageSize
  )
  const pageToken = request.pageToken ?? ''
  const fee =
    typeof request.fee === 'number' && Number.isFinite(request.fee) ? request.fee : undefined
  const hooks =
    typeof request.hooks === 'string' && request.hooks.trim() !== ''
      ? request.hooks.trim().toLowerCase()
      : undefined
  const tickSpacing =
    typeof request.tickSpacing === 'number' && Number.isFinite(request.tickSpacing)
      ? request.tickSpacing
      : undefined

  return {
    token0,
    token1,
    chainIds,
    protocolVersions,
    pageSize,
    pageToken,
    fee,
    hooks,
    tickSpacing,
  }
}

function poolMatchesFeeAndHooks(
  pool: Pool,
  fee: number | undefined,
  hooks: string | undefined
): boolean {
  if (fee !== undefined && pool.fee !== fee) {
    return false
  }
  if (hooks !== undefined) {
    const poolHooks = (pool.hooks?.address ?? '').toLowerCase()
    const want = hooks.toLowerCase()
    // Missing hooks on legacy rows: only match when request asks for zero/empty hooks.
    if (!poolHooks) {
      return want === '' || want === '0x0000000000000000000000000000000000000000'
    }
    if (poolHooks !== want) {
      return false
    }
  }
  return true
}

/**
 * Convert local pool data to Create-compatible Pool protobuf (not Pair).
 * V3/V4 include sqrtPriceX96 / liquidity / tick so getPoolFromRest can rebuild SDK pools.
 */
function convertLocalPoolToPool(
  pool: LocalPoolDataSource,
  chainId: number,
  config: ListPoolsConfig
): Pool | null {
  try {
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

    const protoPv = localVersionToProto(pool.protocolVersion)
    const isV4 = pool.protocolVersion === 'V4'
    const isV3 = pool.protocolVersion === 'V3'
    const canonicalPoolId = isV4
      ? (pool.poolId ?? pool.id).toLowerCase()
      : (pool.address ?? pool.id).toLowerCase()

    const poolProtobuf = new Pool()
    const anyPool = poolProtobuf as unknown as Record<string, unknown>
    anyPool.poolId = canonicalPoolId
    anyPool.token0 = pool.token0.address.toLowerCase()
    anyPool.token1 = pool.token1.address.toLowerCase()
    anyPool.protocolVersion = protoPv
    anyPool.chainId = chainId
    anyPool.fee = convertFeeTierToFeeBips(pool.feeTier)
    anyPool.isDynamicFee = false
    anyPool.totalLiquidityUsd = extractNumericValue(pool.totalValueLockedUSD || pool.totalLiquidity)
    anyPool.apr = 0
    anyPool.boostedApr = 0
    anyPool.totalApr = 0

    if (isV3 || isV4) {
      // Same contract as tradingApi parseV3PoolApi / normalizeLocalPoolV3V4TickInPlace:
      // emit the derived sqrt and matching tick so clients never hit PRICE_BOUNDS.
      const sqrt = deriveV3SqrtRatioX96FromLocalPoolData(pool)
      const tickFromSqrt = getTickAtSqrtRatioX96Safe(sqrt)
      anyPool.sqrtPriceX96 = sqrt
      anyPool.tick = tickFromSqrt ?? parseTick(pool.tick)
      anyPool.liquidity = extractNumericValue(pool.liquidity)
    } else {
      anyPool.tick = 0
      anyPool.liquidity = '0'
      anyPool.sqrtPriceX96 = '0'
    }

    if (isV4) {
      const hooksAddr =
        pool.hook?.address?.trim().toLowerCase() || '0x0000000000000000000000000000000000000000'
      anyPool.hooks = new Hook({ address: hooksAddr })
      anyPool.tickSpacing = resolveV4TickSpacingFromPoolId({
        currency0: String(anyPool.token0),
        currency1: String(anyPool.token1),
        fee: Number(anyPool.fee) || 0,
        hooks: hooksAddr,
        poolId: canonicalPoolId,
      })
    } else if (isV3) {
      // V3 factory feeAmountTickSpacing — same as v3-sdk TICK_SPACINGS[fee]
      anyPool.tickSpacing = resolveV3TickSpacingFromFee(Number(anyPool.fee) || 0)
    } else {
      // V2 has no concentrated ticks
      anyPool.tickSpacing = 0
    }

    if (config.enableDetailedLogging) {
      getLogger().debug('ListPools: Converted local pool to Pool', {
        chainId,
        poolId: canonicalPoolId,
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
  fee: number | undefined,
  hooks: string | undefined,
  config: ListPoolsConfig
): Promise<Pool[]> {
  const allPools: Pool[] = []

  let skip = 0
  if (pageToken) {
    const match = pageToken.match(/page_(\d+)_(\d+)/)
    if (match) {
      skip = parseInt(match[2], 10)
    }
  }

  const queryV2 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V2)
  const queryV3 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V3)
  const queryV4 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V4)

  try {
    const chainsToProcess = chainIds.length > 0 ? chainIds : [1]

    for (const chainId of chainsToProcess) {
      const chain = getChainFromChainId(chainId)
      if (!chain) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPools: Unsupported chainId for local data', { chainId })
        }
        continue
      }

      if (config.filterTestnets && isTestnetChainId(chainId)) {
        if (config.enableDetailedLogging) {
          getLogger().debug('ListPools: Filtering out testnet chain', { chainId, chain })
        }
        continue
      }

      try {
        let localPools: LocalPoolDataSource[] = []

        if (token0 && token1) {
          localPools = getLocalPoolsForTokenPair(chainId, token0.toLowerCase(), token1.toLowerCase())
        } else {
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

        for (const pool of localPools) {
          if (!pool.id || !pool.token0 || !pool.token1) {
            continue
          }
          if (!shouldKeepLocalPoolByQualityGate(pool, config)) {
            continue
          }

          const poolProtocolVersion =
            pool.protocolVersion === 'V2'
              ? ProtocolVersion.V2
              : pool.protocolVersion === 'V3'
                ? ProtocolVersion.V3
                : pool.protocolVersion === 'V4'
                  ? ProtocolVersion.V4
                  : ProtocolVersion.V2

          if (
            (queryV2 && poolProtocolVersion === ProtocolVersion.V2) ||
            (queryV3 && poolProtocolVersion === ProtocolVersion.V3) ||
            (queryV4 && poolProtocolVersion === ProtocolVersion.V4)
          ) {
            const poolProtobuf = convertLocalPoolToPool(pool, chainId, config)
            if (poolProtobuf && poolMatchesFeeAndHooks(poolProtobuf, fee, hooks)) {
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

function wantsV4(protocolVersions: ProtocolVersion[]): boolean {
  return protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V4)
}

function poolHasCreatePriceFields(pool: Pool): boolean {
  return Boolean(pool.sqrtPriceX96 && pool.sqrtPriceX96 !== '0' && pool.liquidity && pool.liquidity !== '0')
}

async function discoverV4PoolsFromStateView(params: {
  token0: string
  token1: string
  chainIds: number[]
  fee: number
  hooks: string | undefined
  tickSpacing: number | undefined
  filterTestnets: boolean
}): Promise<Pool[]> {
  const chainsToProbe = params.chainIds.length > 0 ? params.chainIds : [1]
  const discovered: Pool[] = []
  for (const chainId of chainsToProbe) {
    if (params.filterTestnets && isTestnetChainId(chainId)) {
      continue
    }
    try {
      const onChain = await fetchV4PoolFromStateViewForListPools({
        chainId,
        token0: params.token0,
        token1: params.token1,
        fee: params.fee,
        hooks: params.hooks,
        tickSpacing: params.tickSpacing,
      })
      if (onChain && poolMatchesFeeAndHooks(onChain, params.fee, params.hooks)) {
        discovered.push(onChain)
      }
    } catch (error) {
      getLogger().debug('getListPools: V4 StateView lookup failed', {
        chainId,
        token0: params.token0,
        token1: params.token1,
        fee: params.fee,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return discovered
}

function mergeDiscoveredV4Pools(pools: Pool[], discovered: Pool[]): Pool[] {
  if (discovered.length === 0) {
    return pools
  }
  const withoutUnpricedV4 = pools.filter(
    (p) => !(p.protocolVersion === ProtocolVersion.V4 && !poolHasCreatePriceFields(p))
  )
  return [...discovered, ...withoutUnpricedV4]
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
    const fullConfig = config
      ? { ...DEFAULT_LIST_POOLS_CONFIG, ...config }
      : loadListPoolsConfig()

    const {
      token0,
      token1,
      chainIds,
      protocolVersions,
      pageSize,
      pageToken,
      fee,
      hooks,
      tickSpacing,
    } = validateRequest(request, fullConfig)

    const cacheKey = CacheKeys.listPools({
      token0,
      token1,
      chainIds: chainIds.length > 0 ? chainIds : undefined,
      protocolVersions: protocolVersions.length > 0 ? protocolVersions : undefined,
      pageSize,
      pageToken,
      fee,
      hooks,
      tickSpacing,
    })

    if (fullConfig.enableCache) {
      if (hasCached(cacheKey)) {
        const cached = getCached<ListPoolsResponse>(cacheKey)
        if (cached !== null && cached !== undefined) {
          if (fullConfig.enableDetailedLogging) {
            getLogger().debug('getListPools: Cache HIT', { cacheKey, token0, token1 })
          }
          return cached
        } else if (fullConfig.enableDetailedLogging) {
          getLogger().debug('getListPools: Cached null value detected, fetching fresh data', {
            cacheKey,
            token0,
            token1,
          })
        }
      }
    }

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('getListPools: Cache MISS, fetching pools', {
        cacheKey,
        token0,
        token1,
        chainIds,
        fee,
        hooks,
        tickSpacing,
        protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
        pageSize,
        pageToken,
      })
    }

    let pools: Pool[] = await fetchPoolsFromLocalData(
      token0,
      token1,
      chainIds,
      protocolVersions,
      pageSize,
      pageToken,
      fee,
      hooks,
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

    // Exact V4 PoolKey (token0/token1/fee[/hooks]): StateView is authoritative for initialized
    // pool price/liquidity — run before subgraph so Create/LP is not blocked on subgraph latency.
    const canProbeV4StateView =
      wantsV4(protocolVersions) && Boolean(token0 && token1) && fee !== undefined
    const lacksPricedV4 =
      pools.length === 0 ||
      !pools.some((p) => p.protocolVersion === ProtocolVersion.V4 && poolHasCreatePriceFields(p))

    if (canProbeV4StateView && lacksPricedV4) {
      const discovered = await discoverV4PoolsFromStateView({
        token0: token0!,
        token1: token1!,
        chainIds,
        fee,
        hooks,
        tickSpacing,
        filterTestnets: fullConfig.filterTestnets,
      })
      if (discovered.length > 0) {
        pools = mergeDiscoveredV4Pools(pools, discovered)
        getLogger().info('getListPools: Resolved V4 pools from StateView', {
          token0,
          token1,
          fee,
          poolCount: discovered.length,
          poolIds: discovered.map((p) => p.poolId),
        })
      }
    }

    // Subgraph discovery when local (+ StateView exact key) still empty
    if (pools.length === 0 && fullConfig.useSubgraph) {
      try {
        pools = await withRpcOperationTimeout(
          fetchPoolsFromSubgraph(
            token0,
            token1,
            chainIds,
            protocolVersions,
            pageSize,
            pageToken,
            fullConfig,
            undefined,
            fee,
            hooks
          ),
          fullConfig.subgraphTimeout,
          'ListPools subgraph query',
        )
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
      }
    }

    // If subgraph returned V4 rows without price fields, enrich via StateView once more.
    if (
      canProbeV4StateView &&
      pools.length > 0 &&
      !pools.some((p) => p.protocolVersion === ProtocolVersion.V4 && poolHasCreatePriceFields(p))
    ) {
      const discovered = await discoverV4PoolsFromStateView({
        token0: token0!,
        token1: token1!,
        chainIds,
        fee: fee!,
        hooks,
        tickSpacing,
        filterTestnets: fullConfig.filterTestnets,
      })
      if (discovered.length > 0) {
        pools = mergeDiscoveredV4Pools(pools, discovered)
        getLogger().info('getListPools: Enriched V4 pools from StateView after subgraph', {
          token0,
          token1,
          fee,
          poolCount: discovered.length,
          poolIds: discovered.map((p) => p.poolId),
        })
      }
    }

    if (fullConfig.maxPoolsPerChain > 0 && chainIds.length > 0) {
      const poolsByChain = new Map<number, Pool[]>()
      for (const pool of pools) {
        const chainId = pool.chainId || 0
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

    let nextPageToken = ''
    if (pools.length >= pageSize) {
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
    responseAny.pools = pools
    responseAny.nextPageToken = nextPageToken

    if (fullConfig.enableCache) {
      setCached(cacheKey, response, getListPoolsTTLMs())
    }

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('getListPools: Returning pools', {
        token0,
        token1,
        chainIds,
        fee,
        protocolVersions: protocolVersions.map((v) => ProtocolVersion[v]),
        poolCount: pools.length,
        hasNextPage: nextPageToken !== '',
      })
    }

    return response
  } catch (error) {
    getLogger().error('Error in getListPools:', error)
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

let cleanupManagerInitialized = false
export async function initializeListPoolsCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    cacheCleanupManager.registerStrategy('listPools', {
      interval: getRecommendedCleanupInterval('LIST_POOLS', {
        frontendPollingInterval: 60 * 1000,
      }),
      cleanupFn: cleanupListPoolsCache,
      description: 'List Pools 缓存清理（1分钟间隔，TTL=2分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

if (shouldScheduleModuleCleanup()) {
  setTimeout(async () => {
    await initializeListPoolsCleanup()
  }, 2000)
}
