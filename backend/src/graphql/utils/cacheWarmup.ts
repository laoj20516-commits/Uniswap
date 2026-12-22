/**
 * Cache Warmup Utilities
 *
 * Provides intelligent cache preloading strategies to reduce query latency
 * by proactively fetching and caching frequently accessed data.
 *
 * ## 启动预热档位 `WARMUP_PROFILE`（默认 `standard`）
 * - **standard**（默认）：完整预热，含 **ExploreStats `ALL_NETWORKS`**（与 REST/Connect Explore 全网约束一致）、SwappableTokens、热门代币、DNS（可选）等；配合 `REDIS_CACHE_ENABLED=true` + 镜像写入后，新实例可通过 `getCachedPreferRedis` 命中共享 exploreStats 键，收紧冷启动首包。
 * - **minimal**：只预热首屏 / Swap / 法币换算路径（`topV3Pools`、`tokens` 从池推导、`swappable_tokens`、bundle/exchange/convert、Query stub）。ExploreStats **`ALL_NETWORKS` 默认仍会预热**（与 `standard` 一致），除非 `WARMUP_EXPLORE_STATS_ON_START=false`；不跑全量 ERC20 `tokens`/`tokenProjects` 等其余重任务；本地开发可设 `WARMUP_PROFILE=minimal` 加快启动。
 *
 * 另：`SKIP_CACHE_WARMUP=true` 跳过 `warmupOnStartup` 与完整 `warmupCriticalGraphQLCachesBeforeListen`，
 * 但 **首屏 tokenProjects**（`warmupFirstScreenTokenProjectsQueryCaches`：空 contracts + ETHEREUM native）
 * 仍在 listen 前执行（与 tradingApiWarmup 同档，避免 Swap 首屏冷 miss）。
 * 程序级：`warmupOnStartup({ skipDns, skipExploreStats, skipSwappableTokens, skipPeriodicBundleWarmup })`；
 * 定时器：`stopPeriodicBundleWarmup()`、`stopExploreStatsWarmupCron()`（优雅退出须调用）。
 *
 * ✅ 仅实现根 Query 级别预热（与 CacheKeyBuilder.ts 的 Query 类型一致）：
 * - Pools: localPools.json
 *   - QueryTopV3PoolsArgs → topV3Pools（warmupTopPoolsCache）
 *   - QueryTopV2PairsArgs → topV2Pairs（warmupTopV2PairsCache）
 *   - QueryTopV4PoolsArgs → topV4Pools（warmupTopV4PoolsCache）
 *   - QueryV2PairArgs → v2Pair（warmupV2PairCache）
 *   - QueryV3PoolArgs → v3Pool（warmupV3PoolCache）
 *   - QueryV4PoolArgs → v4Pool（warmupV4PoolCache）
 *   - ConnectRPC PoolsService/GetPool：`getPool:…` 键（warmupConnectRpcGetPoolCache，与 getPoolService 线上一致）
 *   - v3PoolsForTokenPair, v4PoolsForTokenPair
 * - Tokens: token, tokens, tokenProjects, topTokens
 * - Swappable Tokens: Trading API /v1/swappable_tokens（warmupSwappableTokensCache，与 CacheKeys.swappableTokensByRequest / routeCacheTTL 一致）
 * - Transactions: localTransactions.json
 *   - QueryV2TransactionsArgs → v2Transactions
 *   - QueryV3TransactionsArgs → v3Transactions
 *   - QueryV4TransactionsArgs → v4Transactions
 *   （warmupTransactionsCache）
 * - Protocol: isV3SubgraphStale, historicalProtocolVolume, dailyProtocolTvl
 * - Meta/OG: meta:token, meta:pool（warmupMetaCache，与 metaWebDataCache / queryTokenWebForMeta 对应）
 * - Stub: convert, searchTokens, portfolios, topCollections, nft*, transactionNotification
 *
 * ✅ 与前端实际请求对齐的字段级预热（Token 详情页 / 图表首屏）：
 * - Token.market 子字段：warmupTokenMarketCache（price, totalValueLocked）
 * - Token 图表：warmupTokenChartCache（ohlc, priceHistory, historicalVolume, historicalTvl）对应前端 TokenPrice / TokenHistoricalVolumes / TokenHistoricalTvls 查询
 *
 * 所有缓存预热均使用 CacheKeys.query({ field, ...args }) 与 Query*Args 类型显式对齐，不预热字段级。
 */

import { ERC20_ADDRESSES, NATIVE_ADDRESS_FOR_TRADING_API } from '../../constants/chainAddresses.js'
import { ALL_NETWORKS_ARG } from '../../constants/enabledChains.js'
import { TokenKey } from '../../constants/tokenKeys.js'
import type { Data } from '../../routes/functions/types.js'
import type { ExploreStatsResponse } from '../../services/exploreStatsService.types.js'
import { getCurrentTimestamp, getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'
import { Chain } from '../../types/chain.js'
import type {
  LocalPoolDataSource,
  LocalTokenDataSource,
  LocalTransactionDataSource,
} from '../../types/dataSource.types.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import {
  Currency,
  Currency as CurrencyEnum,
  GraphQLTypename,
  HistoryDuration,
  ProtocolVersion,
  TokenSortableField,
} from '../../types/graphql.js'
import type {
  QueryConvertArgs,
  QueryDailyProtocolTvlArgs,
  QueryHistoricalProtocolVolumeArgs,
  QueryIsV3SubgraphStaleArgs,
  QueryNftActivityArgs,
  QueryNftAssetsArgs,
  QueryNftBalancesArgs,
  QueryNftCollectionBalancesArgs,
  QueryNftCollectionsArgs,
  QueryNftRouteArgs,
  QueryPortfoliosArgs,
  QuerySearchTokensArgs,
  QueryTokenArgs,
  QueryTokensArgs,
  QueryTopCollectionsArgs,
  QueryTopTokensArgs,
  QueryTopV2PairsArgs,
  QueryTopV3PoolsArgs,
  QueryTopV4PoolsArgs,
  QueryTransactionNotificationArgs,
  QueryV2PairArgs,
  QueryV2TransactionsArgs,
  QueryV3PoolArgs,
  QueryV3PoolsForTokenPairArgs,
  QueryV3TransactionsArgs,
  QueryV4PoolArgs,
  QueryV4PoolsForTokenPairArgs,
  QueryV4TransactionsArgs,
} from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { createDnsUtils } from '../../utils/dnsUtils.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId } from '../client.js'
import {
  getHistoricalProtocolStatsByChain,
  getLocalDataSourceApi,
  getLocalFeeData,
  getLocalPoolsByChainId,
  getLocalTokens,
  getLocalTransactionsByChainAndVersion,
} from '../services/localDataService.js'
import {
  setCachedPoolMetaDefaultBase,
  setCachedTokenMetaDefaultBase,
} from '../services/metaWebDataCache.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import { msToSeconds } from './CacheTTL.js'
import {
  cleanArray,
  cleanPoolData,
  cleanTransactionData,
  normalizeReserveUSD,
  type PoolDataInput,
  type TransactionDataInput,
} from './cleanup.js'
import { CACHE_TTL, getCached, getCachedStaleAware, setCached } from './graphQLcache.js'
import { extractTokensFromPools, prefetchTokensFromPools } from './prefetch.js'
import { cacheSet, waitForRedisReady } from './redis.js'
import {
  AddressValidator,
  filterTokenPairsWithValidChainAddress,
  SUPPORTED_CHAINS_FOR_LOCAL_DATA,
} from './validation.js'

// ✅ 环境变量辅助函数（从 unified-cache-config.ts 复制，避免循环依赖）
function getEnvNumber(envKey: string, defaultValue: number): number {
  const value = process.env[envKey]
  if (value === undefined || value === '') {
    return defaultValue
  }
  const parsed = Number(value)
  return isNaN(parsed) ? defaultValue : parsed
}

function getEnvBoolean(envKey: string, defaultValue: boolean): boolean {
  const value = process.env[envKey]
  if (value === undefined || value === '') {
    return defaultValue
  }
  return value.toLowerCase() === 'true' || value === '1'
}

function getWarmupProfile(): 'minimal' | 'standard' {
  const raw = (process.env.WARMUP_PROFILE || 'standard').trim().toLowerCase()
  return raw === 'standard' || raw === 'full' ? 'standard' : 'minimal'
}

// 本地 Warmup 配置（替代直接从 unified-cache-config 导入）
// 仅包含本文件实际使用到的字段，其他高级配置仍留在 unified-cache-config 中
interface StandardWarmupConfig {
  includeAllChains?: boolean
  maxTokens?: number
}

interface CommonTokensWarmupConfig {
  enabled?: boolean
  // 按链配置热门代币列表：{ [chainKey: string]: { address: string; symbol?: string }[] }
  tokens?: Record<string, { address: string; symbol?: string }[]>
}

interface WarmupConfig {
  standard: StandardWarmupConfig
  commonTokens?: CommonTokensWarmupConfig
}

/** 单测 / 无外网 / 显式关闭 DNS 解析预热 */
export type WarmupDnsCacheOptions = { skip?: boolean }

/** 启动预热 `warmupOnStartup` 的程序级开关（与 WARMUP_* env 并存；任一为 true 则跳过对应项） */
export type WarmupOnStartupOptions = {
  skipDns?: boolean
  skipExploreStats?: boolean
  skipSwappableTokens?: boolean
  /** 完成后不启动 currency:ETH 周期刷新（单测、短生命周期进程） */
  skipPeriodicBundleWarmup?: boolean
}

/**
 * 从 chainAddresses.ERC20_ADDRESSES 构建预热代币列表，覆盖所有链及所有已配置的 ERC20 代币。
 * 与 ERC20_ADDRESSES 保持单一数据源，避免重复维护。
 * Solana 链地址为 Base58，不做 toLowerCase；EVM 链地址统一小写。
 */
function buildCommonTokensFromErc20Addresses(): Record<
  string,
  { address: string; symbol: string }[]
> {
  const result: Record<string, { address: string; symbol: string }[]> = {}
  for (const [chain, map] of Object.entries(ERC20_ADDRESSES)) {
    if (!map || typeof map !== 'object') {
      continue
    }
    const isSolana = chain === Chain.Solana
    result[chain] = Object.entries(map).map(([symbol, address]) => ({
      address: isSolana ? address : address.toLowerCase(),
      symbol,
    }))
  }
  return result
}

// 默认 warmup 配置：
// - includeAllChains: 是否预热所有本地支持的链，默认 false（只预热主网链）
// - maxTokens: 每条链预热的最大代币数量，默认 50，可通过环境变量覆盖
// - commonTokens.enabled: 是否预热热门代币列表，默认 true
// - commonTokens.tokens: 从 ERC20_ADDRESSES 派生，覆盖 chainAddresses 中已设置完整的全部链与代币
const DEFAULT_WARMUP_CONFIG: WarmupConfig = {
  standard: {
    includeAllChains: getEnvBoolean('WARMUP_INCLUDE_ALL_CHAINS', false),
    maxTokens: getEnvNumber('WARMUP_MAX_TOKENS', 50),
  },
  commonTokens: {
    enabled: getEnvBoolean('WARMUP_COMMON_TOKENS_ENABLED', true),
    // ✅ 与 chainAddresses.ERC20_ADDRESSES 完全对齐：所有链、所有已配置 ERC20 均参与预热
    tokens: buildCommonTokensFromErc20Addresses(),
  },
}

/**
 * ✅ 将 dataSource.types.ts 中的 FeeData 转换为 GraphQL schema 的 FeeData 类型
 *
 * 确保类型完全匹配 GraphQL schema: type FeeData
 * GraphQL schema 中所有字段都是可选的 (String 而不是 String!)
 */
function convertFeeDataToGraphQLType(feeData: {
  sellFeeBps?: string | null
  buyFeeBps?: string | null
  feeTakenOnTransfer?: boolean | null
  externalTransferFailed?: boolean | null
  sellReverted?: boolean | null
}): ResolversParentTypes['FeeData'] & { _validated?: boolean } {
  return {
    sellFeeBps: feeData.sellFeeBps ?? undefined,
    buyFeeBps: feeData.buyFeeBps ?? undefined,
    feeTakenOnTransfer: feeData.feeTakenOnTransfer ?? undefined,
    externalTransferFailed: feeData.externalTransferFailed ?? undefined,
    sellReverted: feeData.sellReverted ?? undefined,
    _validated: true,
  }
}

/**
 * Warmup popular pools cache for a specific chain
 * ✅ 统一从本地数据源获取数据（localPools.json）
 * This pre-fetches top pools to reduce latency for initial requests
 */
export async function warmupTopPoolsCache(chain: Chain, limit = 10): Promise<void> {
  try {
    // ✅ QueryTopV3PoolsArgs：使用 CacheKeys.query 统一入口
    const args: QueryTopV3PoolsArgs = { chain, first: limit }
    const cacheKey = CacheKeys.query({ field: 'topV3Pools', ...args })

    // Check if already cached (skip warmup if already cached)
    const cached = getCached<LocalPoolDataSource[]>(cacheKey)
    if (cached && cached.length > 0) {
      getLogger().debug(`CacheWarmup: Top pools already cached for ${chain}, skipping warmup`, {
        chain,
        limit,
        cachedCount: cached.length,
      })
      return
    }

    getLogger().debug(`CacheWarmup: Warming up top pools cache for ${chain}`, { limit })

    // Get pools from local data service only
    let pools: LocalPoolDataSource[] = []

    try {
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        // Filter V3 pools
        const v3Pools = localPools.filter((pool: LocalPoolDataSource) => {
          const version = pool.protocolVersion
          return version === ProtocolVersion.V3
        })

        // Sort by TVL if available, otherwise use original order
        const sortedPools = [...v3Pools].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
          const tvlA = a.totalValueLockedUSD?.value
            ? parseFloat(a.totalValueLockedUSD.value.toString())
            : 0
          const tvlB = b.totalValueLockedUSD?.value
            ? parseFloat(b.totalValueLockedUSD.value.toString())
            : 0
          return tvlB - tvlA
        })

        // Take top N pools
        pools = sortedPools.slice(0, limit)
        getLogger().debug(
          `CacheWarmup: Found ${pools.length} V3 pools from local data for ${chain}`,
        )
      }
    } catch (localError) {
      getLogger().debug(`CacheWarmup: Failed to get pools from local data for ${chain}`, {
        error: localError instanceof Error ? localError.message : String(localError),
      })
    }

    // Process and cache pools
    if (pools.length > 0) {
      // Build map from address/id to original LocalPoolDataSource for volume fields
      const poolByKey = new Map(pools.map((p) => [(p.address || p.id || '').toLowerCase(), p]))
      // Clean pool data before caching
      const cleanedPools = cleanArray(pools, (pool) => cleanPoolData(pool as PoolDataInput, chain))
      const poolData = cleanedPools.map((pool) => {
        const localPool = poolByKey.get((pool.address || pool.id || '').toLowerCase())
        // Convert CleanedPoolData to V3Pool format for caching; merge volume/liquidity from LocalPoolDataSource
        const feeTier =
          pool.feeTier !== null && pool.feeTier !== undefined
            ? typeof pool.feeTier === 'number'
              ? pool.feeTier
              : String(pool.feeTier)
            : undefined
        const tvlValue = pool.totalValueLockedUSD
          ? parseFloat(pool.totalValueLockedUSD.toString())
          : 0
        return {
          pool: {
            ...pool,
            feeTier,
            totalValueLockedUSD: {
              __typename: GraphQLTypename.Amount,
              id: `${pool.id}:tvl`,
              value: tvlValue,
              currency: Currency.Usd,
            },
            volume24h: localPool?.volume24h,
            volume30d: localPool?.volume30d,
            volumeUSD: localPool?.volumeUSD,
            totalLiquidity: localPool?.totalLiquidity || localPool?.totalLiquidityAmount,
            totalLiquidityPercentChange24h: localPool?.totalLiquidityPercentChange24h,
            historicalVolume: localPool?.historicalVolume,
          },
          chain,
        }
      })

      // Cache the result
      setCached(cacheKey, poolData, CACHE_TTL.POOL_LIST)
      // ✅ 仅在详细日志模式下输出，减少日志噪音（缓存预热是正常操作）
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`CacheWarmup: Cached ${poolData.length} top V3 pools for ${chain}`, {
          chain,
          poolsCount: poolData.length,
          limit,
          source: 'local',
        })
      }

      // Prefetch token data for pools (project, market, protection info)
      await prefetchTokensFromPools(
        cleanedPools.map((p) => ({
          token0: p.token0 ? { id: p.token0.id } : undefined,
          token1: p.token1 ? { id: p.token1.id } : undefined,
          chain: p.chain,
        })),
        {
          prefetchProject: true,
          prefetchMarket: true,
          parallel: true,
        },
      ).catch((error: unknown) => {
        getLogger().debug(`CacheWarmup: Token prefetch failed for ${chain} (non-critical)`, {
          error: error instanceof Error ? error.message : String(error),
        })
      })
    } else {
      // Log when no pools found (use debug level to reduce noise, but still log for debugging)
      getLogger().debug(`CacheWarmup: No V3 pools found for ${chain}, caching empty array`, {
        chain,
        limit,
        source: 'local',
        note: 'This is normal if local data does not contain V3 pools for this chain',
      })
      // Cache empty array to avoid repeated queries
      setCached(cacheKey, [], CACHE_TTL.POOL_LIST)
    }
  } catch (error) {
    getLogger().warn(`CacheWarmup: Failed to warmup top pools cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      chain,
      limit,
    })
  }
}

/**
 * Warmup cache for multiple chains in parallel
 */
export async function warmupMultipleChains(
  chains: Chain[],
  options: { topPoolsLimit?: number } = {},
): Promise<void> {
  const { topPoolsLimit = 10 } = options

  getLogger().debug(`CacheWarmup: Starting cache warmup for ${chains.length} chains`, {
    chains,
    topPoolsLimit,
  })

  // Warmup in parallel with concurrency limit
  const warmupPromises = chains.map((chain) => warmupTopPoolsCache(chain, topPoolsLimit))
  await Promise.allSettled(warmupPromises)

  getLogger().debug(`CacheWarmup: Completed cache warmup for ${chains.length} chains`)
}

/**
 * Warmup individual V2 pair cache for a specific chain
 * ✅ 预热 v2Pair(chain: Chain!, address: String!): V2Pair 查询的缓存
 * 从本地数据源获取热门 V2 pairs，为每个 pair 构建完整的 V2Pair 对象并缓存
 */
export async function warmupV2PairCache(chain: Chain, limit = 10): Promise<void> {
  try {
    getLogger().debug(`CacheWarmup: Warming up V2 pair cache for ${chain}`, {
      limit,
      source: 'local',
    })

    // ✅ 从本地数据源获取 V2 pairs
    let pairs: LocalPoolDataSource[] = []
    try {
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        // Filter V2 pairs
        const v2Pairs = localPools.filter((pool: LocalPoolDataSource) => {
          const version = pool.protocolVersion
          return version === ProtocolVersion.V2
        })

        // Sort by TVL (totalValueLockedUSD) descending
        const sortedPairs = [...v2Pairs].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
          const tvlA = a.totalValueLockedUSD?.value
            ? parseFloat(a.totalValueLockedUSD.value.toString())
            : 0
          const tvlB = b.totalValueLockedUSD?.value
            ? parseFloat(b.totalValueLockedUSD.value.toString())
            : 0
          return tvlB - tvlA
        })

        pairs = sortedPairs.slice(0, limit)
        getLogger().debug(
          `CacheWarmup: Found ${pairs.length} V2 pairs from local data for ${chain}`,
        )
      }
    } catch (localError) {
      getLogger().debug(`CacheWarmup: Failed to get V2 pairs from local data for ${chain}`, {
        error: localError instanceof Error ? localError.message : String(localError),
      })
    }

    if (pairs.length === 0) {
      getLogger().debug(`CacheWarmup: No V2 pairs found for ${chain}, skipping warmup`)
      return
    }

    // ✅ 为每个 pair 构建完整的 V2Pair 对象并缓存
    let cachedCount = 0
    for (const pair of pairs) {
      try {
        const pairAddress = pair.address || pair.id
        if (!pairAddress) {
          continue
        }

        // Clean and validate pair data
        const cleanedPair = cleanPoolData(pair as PoolDataInput, chain)
        if (!cleanedPair) {
          continue
        }

        // ✅ 构建完整的 V2Pair 对象，包含所有字段数据
        const v2Pair: ResolversParentTypes['V2Pair'] = {
          ...cleanedPair,
          chain,
          address: pairAddress,
          id: pairAddress,
          protocolVersion: ProtocolVersion.V2,
          // ✅ 包含 LocalPoolDataSource 中的字段，供 resolver 从父对象中获取
          volume24h: pair.volume24h,
          volumeUSD: pair.volumeUSD,
          totalLiquidityPercentChange24h: pair.totalLiquidityPercentChange24h,
          historicalVolume: pair.historicalVolume,
          priceHistory: pair.priceHistory,
          totalLiquidity: pair.totalLiquidity || pair.totalLiquidityAmount,
          totalValueLockedUSD: pair.totalValueLockedUSD,
          // ✅ V2 专用字段：reserveUSD, reserve0, reserve1
          reserveUSD: normalizeReserveUSD(pair.reserveUSD, pairAddress),
          reserve0: pair.reserve0,
          reserve1: pair.reserve1,
        } as ResolversParentTypes['V2Pair']

        // ✅ QueryV2PairArgs：使用 CacheKeys.query 统一入口
        const pairArgs: QueryV2PairArgs = { chain, address: pairAddress }
        const cacheKey = CacheKeys.query({ field: 'v2Pair', ...pairArgs })
        setCached(cacheKey, v2Pair, CACHE_TTL.POOL_DATA)
        cachedCount++

        // Prefetch token data in background
        await prefetchTokensFromPools([pair], {
          prefetchProject: true,
          prefetchMarket: true,
          parallel: true,
        }).catch(() => {})
      } catch (error) {
        getLogger().debug(`CacheWarmup: Failed to cache V2 pair for ${chain}`, {
          pairId: pair.id,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    if (cachedCount > 0) {
      // ✅ 仅在详细日志模式下输出，减少日志噪音（缓存预热是正常操作）
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`CacheWarmup: Cached ${cachedCount} V2 pairs for ${chain}`, {
          chain,
          pairsCount: cachedCount,
          limit,
          source: 'local',
        })
      }
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: Error warming up V2 pair cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup top V2 pairs cache for a specific chain
 * ✅ 统一从本地数据源获取数据（localPools.json）
 */
export async function warmupTopV2PairsCache(chain: Chain, limit = 10): Promise<void> {
  try {
    // ✅ QueryTopV2PairsArgs：使用 CacheKeys.query 统一入口
    const args: QueryTopV2PairsArgs = { chain, first: limit }
    const cacheKey = CacheKeys.query({ field: 'topV2Pairs', ...args })
    const cached = getCached<LocalPoolDataSource[]>(cacheKey)
    if (cached && cached.length > 0) {
      getLogger().debug(`CacheWarmup: Top V2 pairs already cached for ${chain}, skipping warmup`)
      return
    }

    getLogger().debug(`CacheWarmup: Warming up top V2 pairs cache for ${chain}`, { limit })
    let pairs: LocalPoolDataSource[] = []

    try {
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        const v2Pairs = localPools.filter((pool: LocalPoolDataSource) => {
          const version = pool.protocolVersion
          return version === ProtocolVersion.V2
        })
        const sortedPairs = [...v2Pairs].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
          const tvlA = a.totalValueLockedUSD?.value
            ? parseFloat(a.totalValueLockedUSD.value.toString())
            : 0
          const tvlB = b.totalValueLockedUSD?.value
            ? parseFloat(b.totalValueLockedUSD.value.toString())
            : 0
          return tvlB - tvlA
        })
        pairs = sortedPairs.slice(0, limit)
        getLogger().debug(
          `CacheWarmup: Found ${pairs.length} V2 pairs from local data for ${chain}`,
        )
      }
    } catch (localError) {
      getLogger().debug(`CacheWarmup: Failed to get V2 pairs from local data for ${chain}`, {
        error: localError instanceof Error ? localError.message : String(localError),
      })
    }

    if (pairs.length > 0) {
      const cleanedPairs = cleanArray(pairs, (pair) => cleanPoolData(pair as PoolDataInput, chain))
      const pairData = cleanedPairs.map((pair) => {
        // Convert CleanedPoolData to LocalPoolDataSource format for caching
        const feeTier =
          pair.feeTier !== null && pair.feeTier !== undefined
            ? typeof pair.feeTier === 'number'
              ? pair.feeTier
              : String(pair.feeTier)
            : undefined
        const tvlValue = pair.totalValueLockedUSD
          ? parseFloat(pair.totalValueLockedUSD.toString())
          : 0
        return {
          pair: {
            ...pair,
            feeTier,
            totalValueLockedUSD: {
              __typename: GraphQLTypename.Amount,
              id: `${pair.id}:tvl`,
              value: tvlValue,
              currency: Currency.Usd,
            },
          },
          chain,
        }
      })
      setCached(cacheKey, pairData, CACHE_TTL.POOL_LIST)
      // ✅ 仅在详细日志模式下输出，减少日志噪音（缓存预热是正常操作）
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`CacheWarmup: Cached ${pairData.length} top V2 pairs for ${chain}`, {
          chain,
          pairsCount: pairData.length,
          limit,
          source: 'local',
        })
      }

      // Prefetch token data for pairs (project, market, protection info)
      await prefetchTokensFromPools(
        cleanedPairs.map((p) => ({
          token0: p.token0 ? { id: p.token0.id } : undefined,
          token1: p.token1 ? { id: p.token1.id } : undefined,
          chain: p.chain,
        })),
        {
          prefetchProject: true,
          prefetchMarket: true,
          parallel: true,
        },
      ).catch(() => {})
    } else {
      // Log when no pairs found (important for debugging)
      getLogger().info(`CacheWarmup: No V2 pairs found for ${chain}, caching empty array`, {
        chain,
        limit,
        source: 'local',
      })
      // Cache empty array to avoid repeated queries
      setCached(cacheKey, [], CACHE_TTL.POOL_LIST)
    }
  } catch (error) {
    getLogger().warn(`CacheWarmup: Failed to warmup top V2 pairs cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup individual V3 pool cache for a specific chain
 * ✅ 预热 v3Pool(chain: Chain!, address: String!): V3Pool 查询的缓存
 * 从本地数据源获取热门 V3 pools，为每个 pool 构建完整的 V3Pool 对象并缓存
 */
export async function warmupV3PoolCache(chain: Chain, limit = 10): Promise<void> {
  try {
    getLogger().debug(`CacheWarmup: Warming up V3 pool cache for ${chain}`, {
      limit,
      source: 'local',
    })

    // ✅ 从本地数据源获取 V3 pools
    let pools: LocalPoolDataSource[] = []
    try {
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        // Filter V3 pools
        const v3Pools = localPools.filter((pool: LocalPoolDataSource) => {
          const version = pool.protocolVersion
          return version === ProtocolVersion.V3
        })

        // Sort by TVL (totalValueLockedUSD) descending
        const sortedPools = [...v3Pools].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
          const tvlA = a.totalValueLockedUSD?.value
            ? parseFloat(a.totalValueLockedUSD.value.toString())
            : 0
          const tvlB = b.totalValueLockedUSD?.value
            ? parseFloat(b.totalValueLockedUSD.value.toString())
            : 0
          return tvlB - tvlA
        })

        pools = sortedPools.slice(0, limit)
        getLogger().debug(
          `CacheWarmup: Found ${pools.length} V3 pools from local data for ${chain}`,
        )
      }
    } catch (localError) {
      getLogger().debug(`CacheWarmup: Failed to get V3 pools from local data for ${chain}`, {
        error: localError instanceof Error ? localError.message : String(localError),
      })
    }

    if (pools.length === 0) {
      getLogger().debug(`CacheWarmup: No V3 pools found for ${chain}, skipping warmup`)
      return
    }

    // ✅ 为每个 pool 构建完整的 V3Pool 对象并缓存
    let cachedCount = 0
    for (const pool of pools) {
      try {
        const poolAddress = pool.address || pool.id
        if (!poolAddress) {
          continue
        }

        // Clean and validate pool data
        const cleanedPool = cleanPoolData(pool as PoolDataInput, chain)
        if (!cleanedPool) {
          continue
        }

        // ✅ 构建完整的 V3Pool 对象，包含所有字段数据
        const v3Pool: ResolversParentTypes['V3Pool'] = {
          ...cleanedPool,
          chain,
          address: poolAddress,
          id: poolAddress,
          protocolVersion: ProtocolVersion.V3,
          // ✅ 包含 LocalPoolDataSource 中的字段，供 resolver 从父对象中获取
          volume24h: pool.volume24h,
          volumeUSD: pool.volumeUSD,
          totalLiquidityPercentChange24h: pool.totalLiquidityPercentChange24h,
          historicalVolume: pool.historicalVolume,
          priceHistory: pool.priceHistory,
          totalLiquidity: pool.totalLiquidity || pool.totalLiquidityAmount,
          totalValueLockedUSD: pool.totalValueLockedUSD,
        } as ResolversParentTypes['V3Pool']

        // ✅ QueryV3PoolArgs：使用 CacheKeys.query 统一入口
        const poolArgs: QueryV3PoolArgs = { chain, address: poolAddress }
        const cacheKey = CacheKeys.query({ field: 'v3Pool', ...poolArgs })
        setCached(cacheKey, v3Pool, CACHE_TTL.POOL_DATA)
        cachedCount++

        // Prefetch token data in background
        await prefetchTokensFromPools([pool], {
          prefetchProject: true,
          prefetchMarket: true,
          parallel: true,
        }).catch(() => {})
      } catch (error) {
        getLogger().debug(`CacheWarmup: Failed to cache V3 pool for ${chain}`, {
          poolId: pool.id,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    if (cachedCount > 0) {
      // ✅ 仅在详细日志模式下输出，减少日志噪音（缓存预热是正常操作）
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`CacheWarmup: Cached ${cachedCount} V3 pools for ${chain}`, {
          chain,
          poolsCount: cachedCount,
          limit,
          source: 'local',
        })
      }
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: Error warming up V3 pool cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup individual V4 pool cache for a specific chain
 * ✅ 预热 v4Pool(chain: Chain!, poolId: String!): V4Pool 查询的缓存
 * 从本地数据源获取热门 V4 pools，为每个 pool 构建完整的 V4Pool 对象并缓存
 */
export async function warmupV4PoolCache(chain: Chain, limit = 10): Promise<void> {
  try {
    getLogger().debug(`CacheWarmup: Warming up V4 pool cache for ${chain}`, {
      limit,
      source: 'local',
    })

    // ✅ 从本地数据源获取 V4 pools
    let pools: LocalPoolDataSource[] = []
    try {
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        // Filter V4 pools
        const v4Pools = localPools.filter((pool: LocalPoolDataSource) => {
          const version = pool.protocolVersion
          return version === ProtocolVersion.V4
        })

        // Sort by TVL (totalValueLockedUSD) descending
        const sortedPools = [...v4Pools].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
          const tvlA = a.totalValueLockedUSD?.value
            ? parseFloat(a.totalValueLockedUSD.value.toString())
            : 0
          const tvlB = b.totalValueLockedUSD?.value
            ? parseFloat(b.totalValueLockedUSD.value.toString())
            : 0
          return tvlB - tvlA
        })

        pools = sortedPools.slice(0, limit)
        getLogger().debug(
          `CacheWarmup: Found ${pools.length} V4 pools from local data for ${chain}`,
        )
      }
    } catch (localError) {
      getLogger().debug(`CacheWarmup: Failed to get V4 pools from local data for ${chain}`, {
        error: localError instanceof Error ? localError.message : String(localError),
      })
    }

    if (pools.length === 0) {
      getLogger().debug(`CacheWarmup: No V4 pools found for ${chain}, skipping warmup`)
      return
    }

    // ✅ 为每个 pool 构建完整的 V4Pool 对象并缓存
    let cachedCount = 0
    for (const pool of pools) {
      try {
        // V4 pools use poolId (64-char hash) instead of address
        const poolId = pool.poolId || pool.id || pool.address
        if (!poolId) {
          continue
        }

        // ✅ Use convertLocalPoolToV4Pool to convert LocalPoolDataSource to V4Pool format
        // Type assertion: pools are already filtered to be V4 pools
        const { convertLocalPoolToV4Pool } = await import('../utils/cleanup.js')
        const v4Pool = await convertLocalPoolToV4Pool(
          pool as LocalPoolDataSource & { protocolVersion: 'V4'; poolId: string; chain: Chain },
        )
        if (!v4Pool) {
          continue
        }

        // ✅ 构建完整的 V4Pool 对象，包含所有字段数据
        const completeV4Pool: ResolversParentTypes['V4Pool'] = {
          ...v4Pool,
          chain,
          poolId,
          id: poolId,
          protocolVersion: ProtocolVersion.V4,
          // ✅ 包含 LocalPoolDataSource 中的字段，供 resolver 从父对象中获取
          volume24h: pool.volume24h,
          volumeUSD: pool.volumeUSD,
          totalLiquidityPercentChange24h: pool.totalLiquidityPercentChange24h,
          historicalVolume: pool.historicalVolume,
          priceHistory: pool.priceHistory,
          totalLiquidity: pool.totalLiquidity || pool.totalLiquidityAmount,
          totalValueLockedUSD: pool.totalValueLockedUSD,
        } as ResolversParentTypes['V4Pool']

        // ✅ QueryV4PoolArgs：使用 CacheKeys.query 统一入口
        const poolArgs: QueryV4PoolArgs = { chain, poolId }
        const cacheKey = CacheKeys.query({ field: 'v4Pool', ...poolArgs })
        setCached(cacheKey, completeV4Pool, CACHE_TTL.V4_POOL_DATA)
        cachedCount++

        // Prefetch token data in background
        await prefetchTokensFromPools([pool], {
          prefetchProject: true,
          prefetchMarket: true,
          parallel: true,
        }).catch(() => {})
      } catch (error) {
        getLogger().debug(`CacheWarmup: Failed to cache V4 pool for ${chain}`, {
          poolId: pool.poolId || pool.id,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    if (cachedCount > 0) {
      // ✅ 仅在详细日志模式下输出，减少日志噪音（缓存预热是正常操作）
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`CacheWarmup: Cached ${cachedCount} V4 pools for ${chain}`, {
          chain,
          poolsCount: cachedCount,
          limit,
          source: 'local',
        })
      }
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: Error warming up V4 pool cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * 与 warmupV3PoolCache / warmupV4PoolCache 相同的本地池筛选：按协议版本过滤、按 TVL 降序、取 top N。
 */
function getTopLocalPoolsForConnectWarmup(
  chain: Chain,
  protocol: 'V3' | 'V4',
  limit: number,
): LocalPoolDataSource[] {
  try {
    const localPools = getLocalPoolsByChainId(getChainId(chain))
    if (!localPools || localPools.length === 0) {
      return []
    }
    const filtered = localPools.filter((pool: LocalPoolDataSource) => {
      const version = pool.protocolVersion
      return protocol === 'V3' ? version === ProtocolVersion.V3 : version === ProtocolVersion.V4
    })
    const sorted = [...filtered].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
      const tvlA = a.totalValueLockedUSD?.value
        ? parseFloat(String(a.totalValueLockedUSD.value))
        : 0
      const tvlB = b.totalValueLockedUSD?.value
        ? parseFloat(String(b.totalValueLockedUSD.value))
        : 0
      return tvlB - tvlA
    })
    return sorted.slice(0, limit)
  } catch {
    return []
  }
}

/**
 * 预热 ConnectRPC GetPool 使用的 `getPool:chainId:poolId:protocolVersion` 缓存。
 * 复用与 warmupV3PoolCache / warmupV4PoolCache 相同的本地热门池列表，对每条调用 getPoolService.getPool（与线上写入一致）。
 */
export async function warmupConnectRpcGetPoolCache(chain: Chain, limit = 10): Promise<void> {
  try {
    const chainIdNum = getChainId(chain)
    getLogger().debug(`CacheWarmup: Warming up ConnectRPC GetPool cache for ${chain}`, {
      limit,
      source: 'local',
    })

    const [getPoolMod, getPoolConfigMod, typesPb] = await Promise.all([
      import('../../services/getPoolService.js'),
      import('../../services/config/getPoolConfig.js'),
      import('@uniswap/client-pools/dist/pools/v1/types_pb.js'),
    ])
    const { getPool } = getPoolMod
    const { loadGetPoolConfig } = getPoolConfigMod
    const PoolsPv = typesPb.ProtocolVersion
    const config = loadGetPoolConfig()

    if (!config.enableCache) {
      getLogger().debug(
        `CacheWarmup: GetPool enableCache=false, skipping Connect GetPool warmup for ${chain}`,
      )
      return
    }

    let warmed = 0

    const v3Pools = getTopLocalPoolsForConnectWarmup(chain, 'V3', limit)
    for (const pool of v3Pools) {
      const poolId = (pool.address || pool.id)?.trim()
      if (!poolId) {
        continue
      }
      try {
        await getPool({ chainId: chainIdNum, poolId, protocolVersion: PoolsPv.V3 }, config)
        warmed++
      } catch (error) {
        getLogger().debug(`CacheWarmup: Connect GetPool V3 warmup skipped/failed`, {
          chain,
          poolId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    const v4Pools = getTopLocalPoolsForConnectWarmup(chain, 'V4', limit)
    for (const pool of v4Pools) {
      const poolId = (pool.poolId || pool.id || pool.address)?.trim()
      if (!poolId) {
        continue
      }
      try {
        await getPool({ chainId: chainIdNum, poolId, protocolVersion: PoolsPv.V4 }, config)
        warmed++
      } catch (error) {
        getLogger().debug(`CacheWarmup: Connect GetPool V4 warmup skipped/failed`, {
          chain,
          poolId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    if (warmed > 0 && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(`CacheWarmup: Connect GetPool cache warmed for ${chain}`, {
        chain,
        warmed,
        v3Candidates: v3Pools.length,
        v4Candidates: v4Pools.length,
        limit,
      })
    }
    if (v3Pools.length === 0 && v4Pools.length === 0) {
      getLogger().debug(
        `CacheWarmup: No local V3/V4 pools for Connect GetPool warmup on ${chain}, skipping`,
      )
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: Error warming up Connect GetPool cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup top V4 pools cache for a specific chain
 * ✅ 统一从本地数据源获取数据（localPools.json）
 */
export async function warmupTopV4PoolsCache(chain: Chain, limit = 10): Promise<void> {
  try {
    // ✅ QueryTopV4PoolsArgs：使用 CacheKeys.query 统一入口
    const args: QueryTopV4PoolsArgs = { chain, first: limit }
    const cacheKey = CacheKeys.query({ field: 'topV4Pools', ...args })
    const cached = getCached<LocalPoolDataSource[]>(cacheKey)
    if (cached && cached.length > 0) {
      getLogger().debug(`CacheWarmup: Top V4 pools already cached for ${chain}, skipping warmup`)
      return
    }

    getLogger().debug(`CacheWarmup: Warming up top V4 pools cache for ${chain}`, { limit })
    let pools: LocalPoolDataSource[] = []

    try {
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        // Filter V4 pools only by protocolVersion (not by hasPoolId, as that would match all pools)
        const v4Pools = localPools.filter((pool: LocalPoolDataSource) => {
          const version = pool.protocolVersion
          return version === ProtocolVersion.V4
        })
        const sortedPools = [...v4Pools].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
          const tvlA = a.totalValueLockedUSD?.value
            ? parseFloat(a.totalValueLockedUSD.value.toString())
            : 0
          const tvlB = b.totalValueLockedUSD?.value
            ? parseFloat(b.totalValueLockedUSD.value.toString())
            : 0
          return tvlB - tvlA
        })
        pools = sortedPools.slice(0, limit)
        getLogger().debug(
          `CacheWarmup: Found ${pools.length} V4 pools from local data for ${chain}`,
        )
      }
    } catch {
      getLogger().debug(`CacheWarmup: Failed to get V4 pools from local data for ${chain}`)
    }

    if (pools.length > 0) {
      const cleanedPools = cleanArray(pools, (pool) => cleanPoolData(pool as PoolDataInput, chain))
      const poolData = cleanedPools.map((pool) => {
        // Convert CleanedPoolData to LocalPoolDataSource format for caching
        const feeTier =
          pool.feeTier !== null && pool.feeTier !== undefined
            ? typeof pool.feeTier === 'number'
              ? pool.feeTier
              : String(pool.feeTier)
            : undefined
        const tvlValue = pool.totalValueLockedUSD
          ? parseFloat(pool.totalValueLockedUSD.toString())
          : 0
        return {
          pool: {
            ...pool,
            feeTier,
            totalValueLockedUSD: {
              __typename: GraphQLTypename.Amount,
              id: `${pool.id}:tvl`,
              value: tvlValue,
              currency: Currency.Usd,
            },
          },
          chain,
        }
      })
      setCached(cacheKey, poolData, CACHE_TTL.POOL_LIST)
      // ✅ 仅在详细日志模式下输出，减少日志噪音（缓存预热是正常操作）
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`CacheWarmup: Cached ${poolData.length} top V4 pools for ${chain}`, {
          chain,
          poolsCount: poolData.length,
          limit,
          source: 'local',
        })
      }
      await prefetchTokensFromPools(
        cleanedPools.map((p) => ({
          token0: p.token0 ? { id: p.token0.id } : undefined,
          token1: p.token1 ? { id: p.token1.id } : undefined,
          chain: p.chain,
        })),
        {
          prefetchProject: true,
          prefetchMarket: true,
          parallel: true,
        },
      ).catch(() => {})
    } else {
      // Log when no pools found (use debug level to reduce noise, but still log for debugging)
      getLogger().debug(`CacheWarmup: No V4 pools found for ${chain}, caching empty array`, {
        chain,
        limit,
        source: 'local',
        note: 'This is normal if local data does not contain V4 pools for this chain',
      })
      // Cache empty array to avoid repeated queries
      setCached(cacheKey, [], CACHE_TTL.POOL_LIST)
    }
  } catch (error) {
    getLogger().warn(`CacheWarmup: Failed to warmup top V4 pools cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup transactions cache for a specific chain and version
 * ✅ 统一从本地数据源获取数据（localTransactions.json）
 */
export async function warmupTransactionsCache(
  chain: Chain,
  version: ProtocolVersion,
  limit = 25,
): Promise<void> {
  try {
    // ✅ QueryV2TransactionsArgs / QueryV3TransactionsArgs / QueryV4TransactionsArgs：使用 CacheKeys.query 统一入口
    const v2Args: QueryV2TransactionsArgs = { chain, first: limit }
    const v3Args: QueryV3TransactionsArgs = { chain, first: limit }
    const v4Args: QueryV4TransactionsArgs = { chain, first: limit }
    const cacheKey =
      version === ProtocolVersion.V2
        ? CacheKeys.query({ field: 'v2Transactions', ...v2Args })
        : version === ProtocolVersion.V3
        ? CacheKeys.query({ field: 'v3Transactions', ...v3Args })
        : version === ProtocolVersion.V4
        ? CacheKeys.query({ field: 'v4Transactions', ...v4Args })
        : undefined
    if (!cacheKey) {
      throw new Error(`Invalid protocol version: ${version}`)
    }
    const cached = getCached<LocalTransactionDataSource[]>(cacheKey)
    if (cached && cached.length > 0) {
      getLogger().debug(
        `CacheWarmup: ${version} transactions already cached for ${chain}, skipping warmup`,
      )
      return
    }

    getLogger().debug(`CacheWarmup: Warming up ${version} transactions cache for ${chain}`, {
      limit,
    })
    let transactions: LocalTransactionDataSource[] = []

    try {
      const txType =
        version === 'V2' ? 'v2Transactions' : version === 'V3' ? 'v3Transactions' : 'v4Transactions'
      const raw = getLocalDataSourceApi().getDataSource(txType, chain)
      const localTransactions = Array.isArray(raw)
        ? (raw as LocalTransactionDataSource[])
        : getLocalTransactionsByChainAndVersion(chain, version as unknown as ProtocolVersion)
      if (localTransactions && localTransactions.length > 0) {
        const sorted = [...localTransactions].sort(
          (a: LocalTransactionDataSource, b: LocalTransactionDataSource) => {
            const tsA = a.timestamp ? new Date(a.timestamp).getTime() : 0
            const tsB = b.timestamp ? new Date(b.timestamp).getTime() : 0
            return tsB - tsA
          },
        )
        transactions = sorted.slice(0, limit)
        getLogger().debug(
          `CacheWarmup: Found ${transactions.length} ${version} transactions from local data for ${chain}`,
        )
      }
    } catch {
      getLogger().debug(
        `CacheWarmup: Failed to get ${version} transactions from local data for ${chain}`,
      )
    }

    if (transactions.length > 0) {
      const cleanedTransactions = cleanArray(transactions, (tx) =>
        cleanTransactionData(tx as TransactionDataInput, chain),
      )
      setCached(cacheKey, cleanedTransactions, CACHE_TTL.TRANSACTIONS)
      getLogger().info(
        `CacheWarmup: Cached ${cleanedTransactions.length} ${version} transactions for ${chain}`,
        {
          chain,
          version,
          transactionsCount: cleanedTransactions.length,
          limit,
          source: 'local',
        },
      )
    } else {
      // Log when no transactions found (use debug level to reduce noise, but still log for debugging)
      getLogger().debug(
        `CacheWarmup: No ${version} transactions found for ${chain}, caching empty array`,
        {
          chain,
          version,
          limit,
          source: 'local',
          note: 'This is normal if local data does not contain transactions for this chain/version',
        },
      )
      // Cache empty array to avoid repeated queries
      setCached(cacheKey, [], CACHE_TTL.TRANSACTIONS)
    }
  } catch (error) {
    getLogger().warn(`CacheWarmup: Failed to warmup ${version} transactions cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup top tokens cache for a specific chain
 * ✅ 统一从本地数据源获取数据（localTokens.json, unifiedDataSource.json）
 * Extracts tokens from top pools and caches them
 * Also prefetches token basic data, project, and market data
 */
export async function warmupTokenCache(chain: Chain, limit = 50): Promise<void> {
  try {
    getLogger().debug(`CacheWarmup: Warming up top tokens cache for ${chain}`, {
      limit,
      source: 'local',
    })

    const allPools: LocalPoolDataSource[] = []
    try {
      // ✅ 从本地数据源获取 pools（优先使用 api.getDataSource）
      const chainId = getChainId(chain)
      const rawPools = getLocalDataSourceApi().getDataSource('pools', chainId)
      const localPools = Array.isArray(rawPools)
        ? (rawPools as LocalPoolDataSource[])
        : getLocalPoolsByChainId(chainId)
      if (localPools && localPools.length > 0) {
        const sortedPools = [...localPools].sort(
          (a: LocalPoolDataSource, b: LocalPoolDataSource) => {
            const tvlA = a.totalValueLockedUSD?.value
              ? parseFloat(a.totalValueLockedUSD.value.toString())
              : 0
            const tvlB = b.totalValueLockedUSD?.value
              ? parseFloat(b.totalValueLockedUSD.value.toString())
              : 0
            return tvlB - tvlA
          },
        )
        allPools.push(...sortedPools.slice(0, limit))
      }
    } catch (localError) {
      getLogger().debug(`CacheWarmup: Failed to get pools for token warmup for ${chain}`, {
        error: localError instanceof Error ? localError.message : String(localError),
        source: 'local',
      })
    }

    if (allPools.length > 0) {
      // ✅ 使用传入的 chain 参数作为 fallback，确保提取的 tokens 使用正确的 chain
      const tokens = extractTokensFromPools(allPools, chain)
      if (tokens.length > 0) {
        // ✅ 从本地数据源预取 token 基础数据（使用 tokensService.queryTokens）
        const { queryTokens } = await import('../services/tokensService.js')
        // ✅ 转换 tokens 为 ContractInput 格式，并验证 chain
        const contracts: ContractInput[] = tokens
          .map((t: { chain: Chain; address: string }): ContractInput | null => {
            try {
              // ✅ 验证 chain 是否为有效的 Chain enum 值
              const validatedChain = AddressValidator.validateChain(t.chain, 'chain')
              return {
                chain: validatedChain,
                address: t.address,
              } as ContractInput
            } catch (error: unknown) {
              getLogger().debug('CacheWarmup: Invalid chain in extracted token, skipping', {
                chain: t.chain,
                address: t.address,
                error: error instanceof Error ? error.message : String(error),
              })
              return null
            }
          })
          .filter((c: ContractInput | null): c is ContractInput => c !== null)
        // 📌 写入 Token 缓存时，tokensService 必须保证每个 Token 包含 id（格式 "chain:address"）、chain、address，
        // 否则 Token.project / Token.feeData / Token.protectionInfo 会报 missing required fields（参见 CacheKeyBuilder.token JSDoc）
        await queryTokens(contracts, {
          batchSize: 50,
          concurrency: 5,
          enableCache: true,
          cacheTTL: CACHE_TTL.TOKEN,
          useFullQuery: true,
          context: {},
        }).catch((error) => {
          getLogger().debug(`CacheWarmup: Failed to prefetch token basic data for ${chain}`, {
            error: error instanceof Error ? error.message : String(error),
            source: 'local',
          })
        })

        getLogger().info(
          `CacheWarmup: Prefetched ${tokens.length} tokens for ${chain} (Query root: tokens/token)`,
          {
            chain,
            tokensCount: tokens.length,
            source: 'local',
          },
        )

        // Cache topTokens query result (default: page=1, pageSize=100, orderBy=POPULARITY)
        // ✅ 使用 CacheKeys.query 统一入口（Query 根级别）
        const topTokensCacheKey = CacheKeys.query({
          field: 'topTokens',
          chain,
          page: 1,
          pageSize: 100,
          orderBy: TokenSortableField.Popularity,
        })
        getLogger().debug(
          `CacheWarmup: Generated topTokens cache key (will be cached by resolver on first query): ${topTokensCacheKey}`,
          {
            chain,
            cacheKey: topTokensCacheKey,
            source: 'local',
          },
        )
      } else {
        getLogger().info(`CacheWarmup: No tokens found for ${chain}, caching empty array`, {
          chain,
          limit,
          source: 'local',
        })
        // ✅ 使用 CacheKeys.query 统一入口（Query 根级别）
        const topTokensCacheKey = CacheKeys.query({
          field: 'topTokens',
          chain: chain as Chain,
          page: 1,
          pageSize: 100,
          orderBy: TokenSortableField.Popularity,
        })
        setCached(topTokensCacheKey, [], CACHE_TTL.TOP_TOKENS)
      }
    }
  } catch (error) {
    getLogger().warn(`CacheWarmup: Failed to warmup top tokens cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
      source: 'local',
    })
  }
}

/**
 * Warmup token fee data cache for tokens from top pools
 * ✅ 统一从本地数据源获取数据（localFeeData.json）
 * Stores fee data in Redis (Layer3) for cross-server sharing
 */
export async function warmupTokenFeeDataCache(chain: Chain): Promise<void> {
  try {
    getLogger().debug(`CacheWarmup: Warming up token fee data cache for ${chain} (Redis Layer3)`)
    const { getTTLByKeySync } = await import('./CacheTTL.js')

    const allPools: LocalPoolDataSource[] = []
    try {
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        const sortedPools = [...localPools].sort(
          (a: LocalPoolDataSource, b: LocalPoolDataSource) => {
            const tvlA = a.totalValueLockedUSD?.value
              ? parseFloat(a.totalValueLockedUSD.value.toString())
              : 0
            const tvlB = b.totalValueLockedUSD?.value
              ? parseFloat(b.totalValueLockedUSD.value.toString())
              : 0
            return tvlB - tvlA
          },
        )
        allPools.push(...sortedPools.slice(0, 20))
      }
    } catch {
      getLogger().debug(`CacheWarmup: Failed to get pools for fee data warmup for ${chain}`)
    }

    if (allPools.length > 0) {
      const tokens = extractTokensFromPools(allPools, chain)
      let cachedCount = 0

      // Use Promise.allSettled for parallel processing
      const cachePromises = tokens.map(async (token: { chain: Chain; address: string }) => {
        try {
          const feeData = getLocalFeeData(chain, token.address)
          if (feeData) {
            const cacheKey = CacheKeys.tokenFeeData({ chain, address: token.address })
            const ttlMs = getTTLByKeySync(cacheKey)
            const graphqlFeeData = convertFeeDataToGraphQLType(feeData)
            setCached(cacheKey, graphqlFeeData, ttlMs)
            return true
          }
          return false
        } catch (error) {
          getLogger().debug(`CacheWarmup: Failed to cache fee data for token ${token.address}`, {
            error: error instanceof Error ? error.message : String(error),
          })
          return false
        }
      })

      const results = await Promise.allSettled(cachePromises)
      cachedCount = results.filter(
        (r: PromiseSettledResult<boolean>) => r.status === 'fulfilled' && r.value === true,
      ).length

      if (cachedCount > 0) {
        getLogger().info(
          `CacheWarmup: Cached fee data for ${cachedCount} tokens on ${chain} (memory + Redis mirror when enabled)`,
          {
            chain,
            tokensCount: tokens.length,
            feeDataCached: cachedCount,
          },
        )
      }
    }
  } catch (error) {
    getLogger().warn(`CacheWarmup: Failed to warmup token fee data cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * 获取用于 Token 字段级预热的 tokens 列表（优先含 market 数据的 localTokens，其次 pools）
 * 供 warmupTokenMarketCache、warmupTokenProtectionInfoCache、warmupTokenTransactionsCache 复用
 */
/** Exported for tests: Token.market / chart field warmup inventory (includes native ''). */
export function getTokensForTokenFieldWarmup(
  chain: Chain,
  limit: number,
): Array<{ chain: Chain; address: string }> {
  const chainId = getChainId(chain)
  const poolTokens = extractTokensFromPools(
    (getLocalPoolsByChainId(chainId) ?? []).slice(0, Math.max(limit, 100)),
    chain,
  )
  const localTokens = getLocalTokens().filter(
    (t: LocalTokenDataSource) => (t.chainId ?? chainId) === chainId,
  )

  const seen = new Set<string>()
  const result: Array<{ chain: Chain; address: string }> = []

  // Native token (empty address): resolver uses CacheKeys.tokenMarket(chain, '', currency).
  // Include Solana so Token:SOLANA: / Token.market native path is warmed (aligned with Query.token empty key).
  {
    const nativeKey = `${chain}:`
    if (!seen.has(nativeKey)) {
      seen.add(nativeKey)
      result.push({ chain, address: '' })
    }
  }

  const hasMarketData = (t: LocalTokenDataSource) =>
    (t.market?.price?.value != null && typeof t.market.price.value === 'number') ||
    (t.market?.totalValueLocked?.value != null &&
      typeof t.market.totalValueLocked.value === 'number') ||
    (t.price != null && typeof t.price === 'number')

  // 1. Prefer local tokens with market data (best for Token.market warmup)
  for (const t of localTokens) {
    if (result.length >= limit) {
      break
    }
    const addr = t.address ?? t.id?.split(':')[1]
    if (!addr || !hasMarketData(t)) {
      continue
    }
    const key = `${chain}:${addr.toLowerCase()}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push({ chain, address: addr })
  }

  // 2. Add pool tokens not yet included
  for (const { chain: c, address } of poolTokens) {
    if (result.length >= limit) {
      break
    }
    const key = `${c}:${address.toLowerCase()}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push({ chain: c, address })
  }

  // 3. Fill with remaining local tokens (no market data) if under limit
  for (const t of localTokens) {
    if (result.length >= limit) {
      break
    }
    const addr = t.address ?? t.id?.split(':')[1]
    if (!addr) {
      continue
    }
    const key = `${chain}:${addr.toLowerCase()}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push({ chain, address: addr })
  }

  // filterTokenPairsWithValidChainAddress requires t.address && isValidAddress, so it drops native (address ''). Keep native entries.
  const nativeEntries = result.filter((r) => r.address === '')
  const nonNative = filterTokenPairsWithValidChainAddress(result.filter((r) => r.address !== ''))
  return [...nativeEntries, ...nonNative]
}

/**
 * Warmup Token.market 字段级缓存（与 resolveFieldCache Token 字段对应）
 * ✅ 统一从本地数据源获取数据，减少 [Token.market] cache MISS
 * ✅ 同时预热 currency: USD 与 currency: ETH（market(currency: USD) / market(currency: ETH)），与 schema 及前端查询一致
 */
export async function warmupTokenMarketCache(chain: Chain, limit = 100): Promise<void> {
  try {
    const tokens = getTokensForTokenFieldWarmup(chain, limit)
    if (tokens.length === 0) {
      return
    }
    let cachedUsd = 0
    let cachedEth = 0
    const { getTokenMarketData } = await import('../services/tokenMarketService.js')
    const { getTTLByKeySync } = await import('./CacheTTL.js')
    const currencies = [CurrencyEnum.Usd, CurrencyEnum.Eth] as const
    for (const currency of currencies) {
      const results = await Promise.allSettled(
        tokens.map(async ({ address }) => {
          const cacheKey = CacheKeys.tokenMarket({ chain, address, currency })
          if (getCached<unknown>(cacheKey) != null) {
            return { cached: false }
          }
          const marketData = await getTokenMarketData(chain, address, currency)
          if (!(marketData?.price ?? marketData?.totalValueLocked)) {
            return { cached: false }
          }
          const ttl = getTTLByKeySync(cacheKey)
          setCached(cacheKey, marketData, ttl)
          return { cached: true }
        }),
      )
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value.cached) {
          if (currency === CurrencyEnum.Usd) {
            cachedUsd++
          } else {
            cachedEth++
          }
        }
      }
    }
    if (cachedUsd > 0 || cachedEth > 0) {
      getLogger().debug(
        `CacheWarmup: Token.market warmed on ${chain} (USD: ${cachedUsd}, ETH: ${cachedEth}; Redis mirror when enabled)`,
      )
    } else if (tokens.length > 0) {
      getLogger().debug(
        `CacheWarmup: Token.market: 0 tokens warmed for ${chain} (${tokens.length} tokens checked, none had price/TVL from local data)`,
        {
          note: 'Add market.price or market.totalValueLocked in unifiedDataSource.tokens, or entries in historicalPrice.json for this chain to warm.',
        },
      )
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupTokenMarketCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/** 前端 Token 图表常用 duration（TokenPrice / TokenHistoricalVolumes / TokenHistoricalTvls） */
const CHART_WARMUP_DURATIONS: HistoryDuration[] = [
  HistoryDuration.Day,
  HistoryDuration.Week,
  HistoryDuration.Month,
]

/**
 * Warmup Token 图表相关字段级缓存（与前端 TokenPrice、TokenHistoricalVolumes、TokenHistoricalTvls 查询对齐）
 * 预热 Token.market 的 ohlc(duration)、priceHistory(duration)、historicalVolume(duration)、historicalTvl(duration)，
 * 使用与 Token_implements_IContract_Resolver 相同的缓存键格式，减少 Token 详情页图表首请 cache MISS。
 */
export async function warmupTokenChartCache(
  chain: Chain,
  limit = 20,
  durations: readonly HistoryDuration[] = CHART_WARMUP_DURATIONS,
): Promise<void> {
  try {
    const { getTokenChartWarmupTargets, mergeTokenChartWarmupTargets } = await import(
      '../services/tokenChartWarmupCatalog.js'
    )
    const catalogTargets = getTokenChartWarmupTargets(chain, limit)
    const supplemental = getTokensForTokenFieldWarmup(chain, limit)
    const tokens = mergeTokenChartWarmupTargets(catalogTargets, supplemental, limit)
    if (tokens.length === 0) {
      return
    }
    const {
      getTokenOHLC,
      getTokenPriceHistory,
      getTokenHistoricalVolume,
      getTokenHistoricalTVL,
      getTokenPricePercentChange,
    } = await import('../services/tokenMarketService.js')
    const { getTTLByKeySync } = await import('./CacheTTL.js')
    const currency = CurrencyEnum.Usd
    let ohlcCount = 0
    let priceHistoryCount = 0
    let volumeCount = 0
    let tvlCount = 0
    let pricePercentChangeCount = 0
    for (const { address } of tokens) {
      for (const duration of durations) {
        try {
          const baseMarketKey = CacheKeys.tokenMarket({ chain, address, currency })
          const ohlcKey = CacheKeys.tokenMarketOhlc({ chain, address, currency, duration })
          if (getCached<unknown>(ohlcKey) == null) {
            const ohlcData = await getTokenOHLC(chain, address, duration, currency)
            if (ohlcData && ohlcData.length > 0) {
              const mapped = ohlcData.map(
                (item: { id?: string; timestamp: number; currency: Currency }) => ({
                  ...item,
                  id: item.id ?? `${item.timestamp}_${currency}`,
                  __typename: GraphQLTypename.TimestampedOhlc,
                }),
              )
              const ttl = getTTLByKeySync(ohlcKey) ?? CACHE_TTL.TOKEN_MARKET
              setCached(ohlcKey, mapped, ttl)
              ohlcCount++
            }
          }
          const priceHistoryKey = CacheKeys.tokenPriceHistory({
            chain,
            address,
            currency,
            duration,
          })
          if (getCached<unknown>(priceHistoryKey) == null) {
            const priceHistoryData = await getTokenPriceHistory(chain, address, duration, currency)
            if (priceHistoryData && priceHistoryData.length > 0) {
              const mapped = priceHistoryData.map(
                (item: { id?: string; timestamp: number; currency: Currency }) => ({
                  ...item,
                  id: item.id ?? `${item.timestamp}_${currency}`,
                  __typename: GraphQLTypename.TimestampedAmount,
                }),
              )
              const ttl = getTTLByKeySync(priceHistoryKey) ?? CACHE_TTL.TOKEN_MARKET
              setCached(priceHistoryKey, mapped, ttl)
              priceHistoryCount++
            }
          }
          const historicalVolumeKey = `${baseMarketKey}:historicalVolume:${duration}`
          if (getCached<unknown>(historicalVolumeKey) == null) {
            const volumeData = await getTokenHistoricalVolume(chain, address, duration, currency)
            if (volumeData && volumeData.length > 0) {
              const mapped = volumeData.map(
                (item: { id?: string; timestamp: number; currency: Currency }) => ({
                  ...item,
                  id: item.id ?? `${item.timestamp}_${currency}`,
                  __typename: GraphQLTypename.TimestampedAmount,
                }),
              )
              const ttl = getTTLByKeySync(historicalVolumeKey) ?? CACHE_TTL.TOKEN_MARKET
              setCached(historicalVolumeKey, mapped, ttl)
              volumeCount++
            }
          }
          const historicalTvlKey = `${baseMarketKey}:historicalTvl:${duration}`
          if (getCached<unknown>(historicalTvlKey) == null) {
            const tvlData = await getTokenHistoricalTVL(chain, address, duration, currency)
            if (tvlData && tvlData.length > 0) {
              const mapped = tvlData.map(
                (item: { id?: string; timestamp: number; currency: Currency }) => ({
                  ...item,
                  id: item.id ?? `${item.timestamp}_${currency}`,
                  __typename: GraphQLTypename.TimestampedAmount,
                }),
              )
              const ttl = getTTLByKeySync(historicalTvlKey) ?? CACHE_TTL.TOKEN_MARKET
              setCached(historicalTvlKey, mapped, ttl)
              tvlCount++
            }
          }
          const pricePercentChangeKey = `${baseMarketKey}:pricePercentChange:${duration}`
          if (getCached<unknown>(pricePercentChangeKey) == null) {
            const ppc = await getTokenPricePercentChange(chain, address, duration, currency)
            if (
              ppc?.value != null &&
              ppc.value !== undefined &&
              !isNaN(ppc.value) &&
              isFinite(ppc.value)
            ) {
              setCached(
                pricePercentChangeKey,
                ppc,
                getTTLByKeySync(pricePercentChangeKey) ?? CACHE_TTL.TOKEN_MARKET,
              )
              pricePercentChangeCount++
            }
          }
        } catch (err) {
          getLogger().debug(
            `CacheWarmup: Token chart warmup failed for ${chain}:${address} duration ${duration}`,
            {
              error: err instanceof Error ? err.message : String(err),
            },
          )
        }
      }
    }
    if (
      ohlcCount > 0 ||
      priceHistoryCount > 0 ||
      volumeCount > 0 ||
      tvlCount > 0 ||
      pricePercentChangeCount > 0
    ) {
      getLogger().debug(
        `CacheWarmup: Token chart warmed on ${chain} (ohlc: ${ohlcCount}, priceHistory: ${priceHistoryCount}, historicalVolume: ${volumeCount}, historicalTvl: ${tvlCount}, pricePercentChange: ${pricePercentChangeCount})`,
      )
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupTokenChartCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Critical chart caches before listen — DAY priceHistory/OHLC for curated TDP tokens (production catalog).
 * Populates layer2 cache (and upstreamGateway sub-key when local historicalPrice is sparse).
 */
export async function warmupCriticalTokenChartCaches(): Promise<void> {
  const { TOKEN_CHART_CRITICAL_WARMUP_DURATIONS } = await import(
    '../services/tokenChartWarmupCatalog.js'
  )
  const limit = getEnvNumber('WARMUP_CRITICAL_CHART_TOKEN_LIMIT', 28)
  const chains: Chain[] = [
    Chain.Ethereum,
    Chain.Polygon,
    Chain.Arbitrum,
    Chain.Optimism,
    Chain.Base,
    Chain.Bnb,
    Chain.Avalanche,
  ]
  const startMs = getCurrentTimestamp()
  await Promise.allSettled(
    chains.map((chain) =>
      warmupTokenChartCache(chain, limit, TOKEN_CHART_CRITICAL_WARMUP_DURATIONS),
    ),
  )
  getLogger().info('CacheWarmup: critical token chart caches ready', {
    chains,
    limit,
    durations: TOKEN_CHART_CRITICAL_WARMUP_DURATIONS,
    durationMs: getCurrentTimestamp() - startMs,
  })
}

/**
 * Warmup Token.protectionInfo 字段级缓存（与 resolveFieldCache Token 字段对应）
 */
export async function warmupTokenProtectionInfoCache(chain: Chain, limit = 30): Promise<void> {
  try {
    const tokens = getTokensForTokenFieldWarmup(chain, limit)
    if (tokens.length === 0) {
      return
    }
    let cached = 0
    const { getTokenProtectionInfo } = await import('../services/protectionInfoService.js')
    const { getTTLByKeySync } = await import('./CacheTTL.js')
    const results = await Promise.allSettled(
      tokens.map(async ({ address }) => {
        const cacheKey = CacheKeys.tokenProtectionInfo({ chain, address })
        if (getCached<unknown>(cacheKey) != null) {
          return { cached: false }
        }
        const info = await getTokenProtectionInfo(chain, address)
        if (!info) {
          return { cached: false }
        }
        const ttl = getTTLByKeySync(cacheKey)
        setCached(cacheKey, info, ttl)
        return { cached: true }
      }),
    )
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value.cached) {
        cached++
      }
    }
    if (cached > 0) {
      getLogger().debug(
        `CacheWarmup: Token.protectionInfo warmed for ${cached} tokens on ${chain} (Redis mirror when enabled)`,
      )
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupTokenProtectionInfoCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup Meta/OG 缓存（与 metaWebDataCache、metaWebDataService 对应）
 * 从本地数据源构建 Data 并写入 meta:token / meta:pool 缓存，减少分享链接首请时的 GraphQL 调用
 */
export async function warmupMetaCache(
  chain: Chain,
  tokenLimit = 50,
  poolLimit = 10,
): Promise<void> {
  try {
    const chainId = getChainId(chain)
    const network = String(chain).toUpperCase()

    const pools = getLocalPoolsByChainId(chainId)
    if (!pools?.length) {
      return
    }

    const sortedPools = [...pools].sort((a: LocalPoolDataSource, b: LocalPoolDataSource) => {
      const tvlA = a.totalValueLockedUSD?.value
        ? parseFloat(String(a.totalValueLockedUSD.value))
        : 0
      const tvlB = b.totalValueLockedUSD?.value
        ? parseFloat(String(b.totalValueLockedUSD.value))
        : 0
      return tvlB - tvlA
    })
    const topPools = sortedPools.slice(0, poolLimit)

    const poolTokens = extractTokensFromPools(topPools, chain)
    const localTokens = getLocalTokens().filter(
      (t: LocalTokenDataSource) => (t.chainId ?? getChainId(t.chain as Chain)) === chainId,
    )
    const tokenByAddr = new Map<string, LocalTokenDataSource>()
    for (const t of localTokens) {
      const addr = t.address ?? t.id?.split(':')[1]
      if (addr) {
        tokenByAddr.set(addr.toLowerCase(), t)
      }
    }

    const seenTokens = new Set<string>()
    let tokenCount = 0
    for (const { address } of poolTokens) {
      if (tokenCount >= tokenLimit) {
        break
      }
      const key = address.toLowerCase()
      if (seenTokens.has(key)) {
        continue
      }
      seenTokens.add(key)
      const localToken = tokenByAddr.get(key)
      const symbol = localToken?.symbol ?? 'UNK'
      const name = localToken?.name ?? 'Token'
      const title = symbol
        ? `Get ${symbol} on Uniswap`
        : name
        ? `Get ${name} on Uniswap`
        : 'View Token on Uniswap'
      const data: Data = {
        title,
        image: '',
        url: '',
        tokenData: { symbol },
        name,
        ogImage: (localToken?.project as { logoUrl?: string } | undefined)?.logoUrl ?? undefined,
      }
      setCachedTokenMetaDefaultBase(network, address, data)
      tokenCount++
    }

    let poolCount = 0
    for (const pool of topPools) {
      const poolId = pool.address ?? pool.poolId ?? pool.id ?? ''
      if (!poolId) {
        continue
      }
      const token0 = pool.token0
      const token1 = pool.token1
      const feeTierNum = pool.feeTier != null ? Number(pool.feeTier) : 3000
      const feeTier = `${feeTierNum / 10_000}%`
      const protocolVersion = (pool.protocolVersion ?? 'V3') as ProtocolVersion
      const name = `${token0?.symbol ?? '?'}/${token1?.symbol ?? '?'}`
      const title = `${name} on Uniswap`
      const data: Data = {
        title,
        image: '',
        url: '',
        name,
        poolData: {
          token0Symbol: token0?.symbol,
          token1Symbol: token1?.symbol,
          feeTier,
          protocolVersion,
        },
      }
      setCachedPoolMetaDefaultBase(network, poolId, data)
      poolCount++
    }

    if (tokenCount > 0 || poolCount > 0) {
      getLogger().debug(
        `CacheWarmup: Meta cache warmed for ${chain} (${tokenCount} tokens, ${poolCount} pools)`,
      )
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupMetaCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/** first 与 timestampCursor 用于 Token.v*Transactions 预热（首页最常见） */
const TOKEN_TRANSACTIONS_WARMUP_FIRST = 25

/**
 * Warmup Token.v2Transactions / Token.v3Transactions / Token.v4Transactions 字段级缓存
 * ✅ 与 Token resolver 使用相同的 CacheKeys.tokenV*Transactions
 * 使用 first=25、timestampCursor=undefined（首页）作为预热参数
 */
export async function warmupTokenTransactionsCache(chain: Chain, limit = 20): Promise<void> {
  try {
    if (AddressValidator.isSolana(chain)) {
      return
    }
    const tokens = getTokensForTokenFieldWarmup(chain, limit)
    if (tokens.length === 0) {
      return
    }

    const { getTokenTransactions } = await import('../services/transactionsService.js')
    const { getTTLByKeySync } = await import('./CacheTTL.js')
    const first = TOKEN_TRANSACTIONS_WARMUP_FIRST
    const timestampCursor: number | undefined = undefined

    let cachedV2 = 0
    let cachedV3 = 0
    let cachedV4 = 0

    const tokenResults = await Promise.allSettled(
      tokens.map(async ({ address }) => {
        const versions = [ProtocolVersion.V2, ProtocolVersion.V3, ProtocolVersion.V4] as const
        return Promise.all(
          versions.map(async (version) => {
            const cacheKey =
              version === ProtocolVersion.V2
                ? CacheKeys.tokenV2Transactions({ chain, address, first, timestampCursor })
                : version === ProtocolVersion.V3
                ? CacheKeys.tokenV3Transactions({ chain, address, first, timestampCursor })
                : CacheKeys.tokenV4Transactions({ chain, address, first, timestampCursor })
            if (getCached<unknown>(cacheKey) != null) {
              return { version, wrote: false } as const
            }
            const transactions = await getTokenTransactions(chain, address, version, {
              first,
              timestampCursor,
            })
            const result = transactions.map(
              (tx: {
                token0: { decimals?: number }
                token1: { decimals?: number }
                [k: string]: unknown
              }) => ({
                ...tx,
                token0: { ...tx.token0, decimals: tx.token0.decimals ?? undefined },
                token1: { ...tx.token1, decimals: tx.token1.decimals ?? undefined },
              }),
            )
            setCached(cacheKey, result, getTTLByKeySync(cacheKey))
            return { version, wrote: true } as const
          }),
        )
      }),
    )
    for (const tokenRes of tokenResults) {
      if (tokenRes.status !== 'fulfilled') {
        continue
      }
      for (const r of tokenRes.value) {
        if (r.wrote) {
          if (r.version === ProtocolVersion.V2) {
            cachedV2++
          } else if (r.version === ProtocolVersion.V3) {
            cachedV3++
          } else {
            cachedV4++
          }
        }
      }
    }

    if (cachedV2 > 0 || cachedV3 > 0 || cachedV4 > 0) {
      getLogger().debug(`CacheWarmup: Token.v*Transactions warmed for ${chain}`, {
        v2: cachedV2,
        v3: cachedV3,
        v4: cachedV4,
      })
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupTokenTransactionsCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup popular tokens cache (from POPULAR_TOKEN_ADDRESSES config)
 * ✅ 统一从本地数据源获取数据（localTokens.json, unifiedDataSource.json）
 * Ensures frequently accessed tokens like UNI, USDC, DAI, etc. are cached
 */
export async function warmupPopularTokensCache(): Promise<void> {
  try {
    getLogger().info('CacheWarmup: Starting popular tokens cache warmup', {
      source: 'local',
    })

    const tokensToWarmup: Array<{ chain: Chain; address: string; symbol?: string }> = []

    const commonTokens = DEFAULT_WARMUP_CONFIG.commonTokens
    if (commonTokens?.enabled === false) {
      getLogger().debug('CacheWarmup: Popular tokens warmup disabled via config', {
        source: 'local',
      })
      return
    }

    const tokenConfig = commonTokens?.tokens
    if (!tokenConfig || Object.keys(tokenConfig).length === 0) {
      // ✅ 改为 debug 级别，因为这是正常的（如果没有配置 popular tokens）
      // Changed to debug level, as this is normal (if no popular tokens are configured)
      getLogger().debug('CacheWarmup: No popular tokens configured to warmup', {
        source: 'local',
        note: "This is normal if you haven't configured popular tokens. System will still warmup tokens from pools.",
      })
      return
    }

    // Collect all popular tokens from all chains
    for (const [chainStr, tokens] of Object.entries(tokenConfig)) {
      const chain = chainStr as Chain
      for (const token of tokens) {
        tokensToWarmup.push({
          chain,
          address: token.address,
          symbol: token.symbol,
        })
      }
    }

    if (tokensToWarmup.length === 0) {
      getLogger().debug('CacheWarmup: No popular tokens to warmup', { source: 'local' })
      return
    }

    getLogger().info(`CacheWarmup: Warming up ${tokensToWarmup.length} popular tokens`, {
      tokensCount: tokensToWarmup.length,
      tokens: tokensToWarmup.slice(0, 10).map((t) => `${t.chain}:${t.symbol || t.address}`),
      source: 'local',
    })

    // ✅ 显式预热 Query 根 token(chain, address)，参数与 QueryTokenArgs 一致
    await Promise.allSettled(tokensToWarmup.map((t) => warmupTokenQueryCache(t.chain, t.address)))

    getLogger().info(`CacheWarmup: Completed popular tokens cache warmup (Query root: token)`, {
      tokensCount: tokensToWarmup.length,
      source: 'local',
    })
  } catch (error) {
    getLogger().warn('CacheWarmup: Failed to warmup popular tokens cache', {
      error: error instanceof Error ? error.message : String(error),
      source: 'local',
    })
  }
}

/**
 * Warmup DNS cache for common image CDN hostnames
 * Pre-resolves frequently accessed image CDN domains to reduce DNS lookup latency
 *
 * ✅ 预热常见图片 CDN 域名的 DNS 解析，减少首次图片请求的延迟
 * Pre-warms DNS resolution for common image CDN domains to reduce latency for first image requests
 *
 * ⚠️ 注意：本地 token-logos 目录中的文件不需要 DNS 解析
 * 系统优先使用本地文件（backend/src/web/token-logos/{chainId}_{address}.png），
 * 只有在本地文件不存在时才使用外部 CDN。
 *
 * Note: Local token-logos files don't require DNS resolution.
 * System prioritizes local files (backend/src/web/token-logos/{chainId}_{address}.png),
 * and only uses external CDNs when local files don't exist.
 */
export async function warmupDnsCache(options?: WarmupDnsCacheOptions): Promise<void> {
  try {
    if (options?.skip) {
      getLogger().debug('CacheWarmup: warmupDnsCache skipped (options.skip=true)')
      return
    }
    let dnsUtils: ReturnType<typeof createDnsUtils> | undefined
    try {
      dnsUtils = createDnsUtils()
    } catch (initError) {
      getLogger().warn('CacheWarmup: Failed to initialize DNS utils (non-critical)', {
        error: initError instanceof Error ? initError.message : String(initError),
        note: 'DNS warmup will be skipped. System will still work normally.',
      })
      return // 提前返回，不继续执行 DNS 预热
    }

    // 常见图片 CDN 域名列表（按使用频率排序）
    // 这些域名仅在本地 token-logos 目录中没有对应文件时使用
    const allHostnames = [
      'assets.coingecko.com', // CoinGecko 图片 CDN (fallback for missing local logos)
      'i.seadn.io', // OpenSea CDN (fallback for missing local logos)
      'gateway.pinata.cloud', // Pinata IPFS 网关 (fallback for IPFS URLs)
      'ipfs.io', // IPFS 公共网关 (fallback for IPFS URLs)
      'cloudflare-ipfs.com', // Cloudflare IPFS 网关 (fallback for IPFS URLs)
      'dweb.link', // Protocol Labs IPFS 网关 (fallback for IPFS URLs)
      'raw.githubusercontent.com', // GitHub Raw (fallback for some token logos)
    ]
    // 可选：跳过无法解析的域名（如 i.seadn.io 在某些网络下），避免启动时报 DNS 失败
    const skipHostsRaw = (process.env.DNS_WARMUP_SKIP_HOSTS || '').trim().toLowerCase()
    const skipHosts = skipHostsRaw
      ? new Set(
          skipHostsRaw
            .split(',')
            .map((h) => h.trim())
            .filter(Boolean),
        )
      : new Set<string>()
    // 使用本地 Docker IPFS 时（IPFS_GATEWAY_URL 含 localhost/127.0.0.1）：自动跳过公网 IPFS 域名 DNS，避免解析失败
    const ipfsGatewayUrl = (process.env.IPFS_GATEWAY_URL || '').trim()
    if (
      ipfsGatewayUrl &&
      (ipfsGatewayUrl.includes('localhost') || ipfsGatewayUrl.includes('127.0.0.1'))
    ) {
      const localIpfsSkip = ['cloudflare-ipfs.com', 'ipfs.io', 'dweb.link', 'gateway.pinata.cloud']
      localIpfsSkip.forEach((h) => skipHosts.add(h.toLowerCase()))
      getLogger().debug(
        'CacheWarmup: Using local IPFS gateway, skipping DNS for public IPFS hostnames',
        {
          IPFS_GATEWAY_URL: ipfsGatewayUrl,
          skipped: localIpfsSkip,
        },
      )
    }
    const commonHostnames = allHostnames.filter((h) => !skipHosts.has(h.toLowerCase()))

    if (skipHosts.size > 0) {
      getLogger().debug('CacheWarmup: Skipping DNS warmup for hostnames (DNS_WARMUP_SKIP_HOSTS)', {
        skipped: Array.from(skipHosts),
        note: 'Ensure token logos are downloaded locally (npm run download:token-logos) if using these CDNs.',
      })
    }

    getLogger().info('CacheWarmup: Starting DNS cache warmup', {
      hostnames: commonHostnames,
      hostnameCount: commonHostnames.length,
      note: 'Local token-logos files are prioritized. DNS is only needed for fallback CDN requests.',
    })

    // 预热系统 DNS 健康检查
    try {
      await dnsUtils.checkSystemDnsHealth()
      getLogger().debug('CacheWarmup: System DNS health check completed', {})
    } catch (error) {
      getLogger().debug('CacheWarmup: System DNS health check failed (non-critical)', {
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // 预热备用 DNS 服务器健康检查（只检查前两个，避免启动时间过长）
    const fallbackDnsServers = ['8.8.8.8', '1.1.1.1'] // Google DNS 和 Cloudflare DNS
    const dnsHealthPromises = fallbackDnsServers.map(async (server) => {
      try {
        if (!dnsUtils) {
          throw new Error('DNS utils not initialized')
        }
        await dnsUtils.checkDnsServerHealth(server, 2000) // 2秒超时
        return { server, healthy: true }
      } catch (error) {
        return {
          server,
          healthy: false,
          error: error instanceof Error ? error.message : String(error),
        }
      }
    })

    const dnsHealthResults = await Promise.allSettled(dnsHealthPromises)
    const healthyServers = dnsHealthResults
      .filter((r) => r.status === 'fulfilled' && r.value.healthy)
      .map((r) => (r.status === 'fulfilled' ? r.value.server : null))
      .filter(Boolean)

    getLogger().debug('CacheWarmup: Fallback DNS servers health check completed', {
      healthyServers,
      totalChecked: fallbackDnsServers.length,
    })

    // 并行预热所有常见域名的 DNS 解析
    const dnsResolvePromises = commonHostnames.map(async (hostname) => {
      try {
        if (!dnsUtils) {
          throw new Error('DNS utils not initialized')
        }
        const ip = await dnsUtils.resolveHostname(hostname, 3) // 最多重试3次
        return { hostname, ip, success: true }
      } catch (error) {
        // ✅ 收集更详细的错误信息
        const errorDetails = {
          message: error instanceof Error ? error.message : String(error),
          code: error instanceof Error && 'code' in error ? String(error.code) : undefined,
          name: error instanceof Error ? error.name : typeof error,
          stack: error instanceof Error ? error.stack : undefined,
        }
        return {
          hostname,
          success: false,
          error: errorDetails.message,
          errorCode: errorDetails.code,
          errorName: errorDetails.name,
        }
      }
    })

    const dnsResults = await Promise.allSettled(dnsResolvePromises)
    const resolved = dnsResults
      .filter((r) => r.status === 'fulfilled' && r.value.success)
      .map((r) => (r.status === 'fulfilled' ? r.value : null))
      .filter(Boolean) as Array<{ hostname: string; ip: string; success: true }>

    const failed = dnsResults
      .filter((r) => r.status === 'fulfilled' && !r.value.success)
      .map((r) => (r.status === 'fulfilled' ? r.value : null))
      .filter(Boolean) as Array<{
      hostname: string
      success: false
      error: string
      errorCode?: string
      errorName?: string
    }>

    getLogger().info('CacheWarmup: DNS cache warmup completed', {
      totalHostnames: commonHostnames.length,
      resolved: resolved.length,
      failed: failed.length,
      resolvedHostnames: resolved.map((r) => `${r.hostname} -> ${r.ip}`),
      failedHostnames: failed.length > 0 ? failed.map((f) => f.hostname) : undefined,
      note: 'DNS resolution failures are non-critical. System will retry on demand. Local token-logos files (backend/src/web/token-logos) are prioritized over CDN.',
    })

    if (failed.length > 0) {
      // ✅ 使用 warn 级别，确保失败信息可见，但标记为非关键；消息中直接打出失败域名
      const failedHostnames = failed.map((f) => f.hostname).join(', ')
      getLogger().warn(
        `CacheWarmup: Some DNS resolutions failed (non-critical): ${failedHostnames}`,
        {
          failedCount: failed.length,
          failedHostnames: failed.map((f) => f.hostname),
          failedDetails: failed.map((f) => ({
            hostname: f.hostname,
            error: f.error,
            errorCode: f.errorCode,
            errorName: f.errorName,
            note: 'Will be retried on first use',
          })),
          resolvedCount: resolved.length,
          totalCount: commonHostnames.length,
          successRate: `${((resolved.length / commonHostnames.length) * 100).toFixed(1)}%`,
          note: 'These failures are non-critical. System will retry on demand. Local token-logos files are prioritized over CDN.',
          suggestion:
            'If DNS failures persist, ensure network connectivity and DNS server availability. Local token-logos files (backend/src/web/token-logos) will be used instead.',
        },
      )
    } else {
      getLogger().debug('CacheWarmup: All DNS resolutions succeeded', {
        resolvedCount: resolved.length,
        resolvedHostnames: resolved.map((r) => `${r.hostname} -> ${r.ip}`),
      })
    }
  } catch (error) {
    getLogger().warn('CacheWarmup: Failed to warmup DNS cache (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
      note: 'DNS resolution will work on-demand. This failure does not affect system functionality.',
    })
  }
}

/** Default interval for ExploreStats warmup cron: 15 min (keeps Redis/memory warm vs 1h ALL_NETWORKS TTL). Override with EXPLORE_STATS_WARMUP_INTERVAL_MS. */
const DEFAULT_EXPLORE_STATS_WARMUP_INTERVAL_MS = 15 * 60 * 1000

/**
 * Warmup ExploreStats cache for key ALL_NETWORKS (REST /explore/stats).
 * Pre-request ExploreStats once at startup so the first user request does not wait on full aggregation.
 * Uses default config; result is written to memory + Redis mirror (when enabled) by getExploreStats → setCached.
 * Can also be called from a scheduled task for periodic refresh across instances.
 * @param forceRefresh - If true, always fetch and overwrite cache (for cron). If false, skip when a **fresh** memory entry exists (stale-while-revalidate entries do not skip).
 * @param options.skip - If true, no-op（单测 / 与 warmupOnStartup 组合跳过重任务）
 */
export async function warmupExploreStatsCache(
  forceRefresh = false,
  options?: { skip?: boolean },
): Promise<void> {
  try {
    if (options?.skip) {
      getLogger().debug('CacheWarmup: warmupExploreStatsCache skipped (options.skip=true)')
      return
    }
    const { getExploreStats } = await import('../../services/exploreStatsService.js')
    const { loadExploreStatsConfig } = await import('../../services/config/exploreStatsConfig.js')
    const config = loadExploreStatsConfig()
    const cacheKey = CacheKeys.exploreStats({
      chainId: ALL_NETWORKS_ARG,
      defaultPoolLimit: config.defaultPoolLimit,
      defaultTokenLimit: config.defaultTokenLimit,
      sortPoolsByTvl: config.sortPoolsByTvl,
      sortTokensByVolume: config.sortTokensByVolume,
      includeTokenStats: config.includeTokenStats,
      includePoolStats: config.includePoolStats,
      filterSpamTokens: config.filterSpamTokens,
      includePriceHistory: config.includePriceHistory,
      includeBoostedApr: config.includeBoostedApr,
    })
    if (!forceRefresh) {
      const swr = getCachedStaleAware<ExploreStatsResponse>(cacheKey)
      if (swr && !swr.isStale && swr.data != null) {
        getLogger().debug(
          'CacheWarmup: ExploreStats ALL_NETWORKS already cached (fresh), skipping warmup',
          {
            cacheKey: CacheKeys.parse(cacheKey),
          },
        )
        return
      }
    }
    const startMs = getCurrentTimestamp()
    getLogger().info('CacheWarmup: Warming up ExploreStats cache (ALL_NETWORKS)', {
      cacheKey: CacheKeys.parse(cacheKey),
      forceRefresh,
    })
    await getExploreStats(ALL_NETWORKS_ARG, config)
    const durationMs = getCurrentTimestamp() - startMs
    getLogger().info('CacheWarmup: ExploreStats warmup completed', {
      chainId: ALL_NETWORKS_ARG,
      durationMs,
      durationSeconds: (durationMs / 1000).toFixed(2),
    })
  } catch (error) {
    getLogger().warn('CacheWarmup: Failed to warmup ExploreStats cache (non-critical)', {
      chainId: ALL_NETWORKS_ARG,
      error: error instanceof Error ? error.message : String(error),
      note: 'First ExploreStats request may be slow. Subsequent requests will use cache.',
    })
  }
}

/**
 * Legacy in-process hook (unit tests). Production Playwright E2E uses
 * `startPlaywrightExploreWarmupWorker` + connect-rest-fixtures — no getExploreStats compute on the HTTP process.
 */
export async function warmupExploreStatsCacheForPlaywrightE2e(): Promise<void> {
  const enabled =
    process.env.PLAYWRIGHT_E2E === '1' ||
    process.env.PLAYWRIGHT_E2E === 'true' ||
    process.env.IS_E2E_TEST === 'true'
  if (!enabled || process.env.DISABLE_CACHE === 'true') {
    return
  }
  const {
    beginPlaywrightExploreWarmup,
    failPlaywrightExploreWarmup,
    markPlaywrightExploreWarmupChainComplete,
    setPlaywrightExploreWarmupReady,
  } = await import('../../utils/playwrightExploreWarmupGate.js')
  const { verifyPlaywrightExploreFixturesReady } = await import(
    '../../services/playwrightExploreWarmup/fixtureReadiness.js'
  )
  beginPlaywrightExploreWarmup()
  try {
    const { PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS } = await import(
      '../../services/playwrightExploreWarmup/constants.js'
    )
    const readiness = verifyPlaywrightExploreFixturesReady()
    if (!readiness.ok) {
      throw new Error(`Missing ExploreStats fixtures: ${readiness.missingChainIds.join(', ')}`)
    }
    for (const chainId of PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS) {
      markPlaywrightExploreWarmupChainComplete(chainId)
    }
    getLogger().info('CacheWarmup: Playwright E2E ExploreStats fixtures verified (in-process)', {
      chains: [...PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS],
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    failPlaywrightExploreWarmup(message)
    getLogger().warn('CacheWarmup: Playwright E2E ExploreStats fixture check failed', {
      error: message,
    })
    return
  } finally {
    setPlaywrightExploreWarmupReady(true)
  }
}

/**
 * Warmup Swappable Tokens cache (Trading API /v1/swappable_tokens).
 * Pre-fetches native-token swappable lists per chain so the first user request hits cache.
 * Cache key 与 CacheKeys.swappableTokensByRequest、routeCacheTTL.getSwappableTokensTTLMs、CacheTTL.SWAPPABLE_TOKENS 一致。
 * @param options.forceRefresh - If true, always fetch and overwrite cache. If false, skip when already cached.
 * @param options.chains - Chains to warm (default: SUPPORTED_CHAINS_FOR_LOCAL_DATA).
 * @param options.skip - If true, no-op（单测 / 无外网 Trading API）
 */
export async function warmupSwappableTokensCache(
  options: {
    forceRefresh?: boolean
    chains?: Chain[]
    skip?: boolean
  } = {},
): Promise<void> {
  const {
    forceRefresh = false,
    chains = [...Array.from(SUPPORTED_CHAINS_FOR_LOCAL_DATA)],
    skip,
  } = options
  try {
    if (skip) {
      getLogger().debug('CacheWarmup: warmupSwappableTokensCache skipped (options.skip=true)')
      return
    }
    const { getSwappableTokensService } = await import(
      '../../routes/tradingApi/services/swappableTokensService.js'
    )
    const nativeTokenIn = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
    const startMs = getCurrentTimestamp()
    getLogger().info('CacheWarmup: Starting SwappableTokens cache warmup', {
      chainCount: chains.length,
      forceRefresh,
    })
    const results = await Promise.allSettled(
      chains.map(async (chain) => {
        const chainId = getChainId(chain)
        const cacheKey = CacheKeys.swappableTokensByRequest({
          tokenIn: nativeTokenIn,
          tokenInChainId: chainId,
        })
        if (!forceRefresh && getCached<unknown>(cacheKey)) {
          getLogger().debug('CacheWarmup: SwappableTokens already cached, skipping', {
            chain,
            chainId,
            cacheKey,
          })
          return
        }
        await getSwappableTokensService({ tokenIn: nativeTokenIn, tokenInChainId: chainId })
      }),
    )
    const fulfilled = results.filter((r) => r.status === 'fulfilled').length
    const rejected = results.filter((r) => r.status === 'rejected').length
    const durationMs = getCurrentTimestamp() - startMs
    getLogger().info('CacheWarmup: SwappableTokens warmup completed', {
      chainCount: chains.length,
      fulfilled,
      rejected,
      durationMs,
    })
    if (rejected > 0) {
      results.forEach((r, i) => {
        if (r.status === 'rejected') {
          getLogger().debug('CacheWarmup: SwappableTokens warmup failed for chain', {
            chain: chains[i],
            error: r.reason instanceof Error ? r.reason.message : String(r.reason),
          })
        }
      })
    }
  } catch (error) {
    getLogger().warn('CacheWarmup: Failed to warmup SwappableTokens cache (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
      note: 'First /v1/swappable_tokens request may be slow. Subsequent requests will use cache.',
    })
  }
}

function isExploreStatsRedisMirrorLikelyEnabled(): boolean {
  if (process.env.DISABLE_CACHE === 'true') {
    return false
  }
  const redis = (process.env.REDIS_CACHE_ENABLED || '').toLowerCase()
  if (redis !== 'true' && redis !== '1') {
    return false
  }
  const mirrorOff = (process.env.GRAPHQL_REDIS_MIRROR_ENABLED || '').toLowerCase()
  if (mirrorOff === 'false' || mirrorOff === '0') {
    return false
  }
  return true
}

let exploreStatsCronFirstTimeout: ReturnType<typeof setTimeout> | null = null
let exploreStatsCronInterval: ReturnType<typeof setInterval> | null = null

/**
 * 停止 ExploreStats 周期刷新（与 `startExploreStatsWarmupCron` 成对；进程退出 / 单测 teardown 应调用）。
 */
export function stopExploreStatsWarmupCron(): void {
  if (exploreStatsCronFirstTimeout != null) {
    clearTimeout(exploreStatsCronFirstTimeout)
    exploreStatsCronFirstTimeout = null
  }
  if (exploreStatsCronInterval != null) {
    clearInterval(exploreStatsCronInterval)
    exploreStatsCronInterval = null
  }
}

/**
 * Start periodic refresh of ExploreStats cache (ALL_NETWORKS + config-hash keys).
 * Uses setInterval; interval from env EXPLORE_STATS_WARMUP_INTERVAL_MS (default 15 min).
 * Disable with EXPLORE_STATS_WARMUP_CRON_ENABLED=false.
 * Each run calls warmupExploreStatsCache(true) to force refresh and re-mirror to Redis (exploreStats:*).
 * 幂等：已存在待触发 timeout 或 interval 时再次调用会直接返回；需重启时先 `stopExploreStatsWarmupCron()`。
 */
export function startExploreStatsWarmupCron(): void {
  if (typeof setInterval === 'undefined') {
    return
  }
  if (exploreStatsCronFirstTimeout != null || exploreStatsCronInterval != null) {
    getLogger().debug('CacheWarmup: ExploreStats warmup cron already active, start skipped')
    return
  }
  const enabled = getEnvBoolean('EXPLORE_STATS_WARMUP_CRON_ENABLED', true)
  if (!enabled) {
    getLogger().debug(
      'CacheWarmup: ExploreStats warmup cron disabled (EXPLORE_STATS_WARMUP_CRON_ENABLED=false)',
    )
    return
  }
  const intervalMs = getEnvNumber(
    'EXPLORE_STATS_WARMUP_INTERVAL_MS',
    DEFAULT_EXPLORE_STATS_WARMUP_INTERVAL_MS,
  )
  /** First tick after this delay (default = intervalMs to avoid overlapping startup warmup). Set to 0 for an early refresh. */
  const firstDelayMs = getEnvNumber('EXPLORE_STATS_WARMUP_CRON_FIRST_DELAY_MS', intervalMs)
  const exploreStatsRedisMirror = isExploreStatsRedisMirrorLikelyEnabled()
  const tick = (): void => {
    void warmupExploreStatsCache(true)
  }
  exploreStatsCronFirstTimeout = setTimeout(() => {
    exploreStatsCronFirstTimeout = null
    tick()
    exploreStatsCronInterval = setInterval(tick, intervalMs)
  }, firstDelayMs)
  getLogger().info('CacheWarmup: ExploreStats warmup cron started', {
    intervalMs,
    intervalMinutes: (intervalMs / 60_000).toFixed(1),
    firstDelayMs,
    firstDelayMinutes: (firstDelayMs / 60_000).toFixed(1),
    exploreStatsRedisMirror,
    note: 'Periodic force refresh of ALL_NETWORKS; when exploreStatsRedisMirror is true (Redis + GRAPHQL_REDIS_MIRROR not disabled), refreshes shared exploreStats keys for new pods.',
  })
}

/**
 * Warmup TokenProject cache for tokens from top pools
 * ✅ 统一从本地数据源获取数据（localTokens.json, unifiedDataSource.json）
 * Prefetches TokenProject data (logo, description, homepage, twitter, etc.) and caches it
 */
export async function warmupTokenProjectCache(chain: Chain, limit = 50): Promise<void> {
  try {
    getLogger().debug(`CacheWarmup: Warming up TokenProject cache for ${chain}`, {
      limit,
      source: 'local',
    })

    // ✅ 从本地数据源获取 tokens
    const tokensToWarmup: Array<{ chain: Chain; address: string }> = []

    try {
      // 方式 1: 从 pools 中提取 tokens
      const localPools = getLocalPoolsByChainId(getChainId(chain))
      if (localPools && localPools.length > 0) {
        const sortedPools = [...localPools].sort(
          (a: LocalPoolDataSource, b: LocalPoolDataSource) => {
            const tvlA = a.totalValueLockedUSD?.value
              ? parseFloat(a.totalValueLockedUSD.value.toString())
              : 0
            const tvlB = b.totalValueLockedUSD?.value
              ? parseFloat(b.totalValueLockedUSD.value.toString())
              : 0
            return tvlB - tvlA
          },
        )
        const topPools = sortedPools.slice(0, limit)
        const tokensFromPools = extractTokensFromPools(topPools, chain)
        tokensToWarmup.push(...tokensFromPools)
      }

      // 方式 2: 直接从本地 tokens 数据源获取热门 tokens
      const localTokens = getLocalTokens()
      if (localTokens && localTokens.length > 0) {
        // 过滤当前链的 tokens，并按项目信息排序（有 project 的优先）
        const chainTokens = localTokens
          .filter((token: LocalTokenDataSource) => {
            const tokenChainId = token.chainId
            const targetChainId = getChainId(chain)
            return tokenChainId === targetChainId
          })
          .sort((a: LocalTokenDataSource, b: LocalTokenDataSource) => {
            // 有 project 的优先
            const aHasProject = a.project ? 1 : 0
            const bHasProject = b.project ? 1 : 0
            if (aHasProject !== bHasProject) {
              return bHasProject - aHasProject
            }
            // 然后按 symbol 排序（热门代币通常有 symbol）
            const aHasSymbol = a.symbol ? 1 : 0
            const bHasSymbol = b.symbol ? 1 : 0
            return bHasSymbol - aHasSymbol
          })
          .slice(0, limit)

        // 转换为预热格式
        const tokensFromLocal = chainTokens
          .map((token: LocalTokenDataSource) => ({
            chain,
            address: token.address || token.id?.split(':')[1] || '',
          }))
          .filter((t) => t.address && t.chain)

        // 合并 tokens（去重）
        const existingAddresses = new Set(tokensToWarmup.map((t) => t.address.toLowerCase()))
        tokensToWarmup.push(
          ...tokensFromLocal.filter((t) => !existingAddresses.has(t.address.toLowerCase())),
        )
      }
    } catch (localError) {
      getLogger().debug(`CacheWarmup: Failed to get tokens for TokenProject warmup for ${chain}`, {
        error: localError instanceof Error ? localError.message : String(localError),
        source: 'local',
      })
    }

    if (tokensToWarmup.length === 0) {
      getLogger().debug(`CacheWarmup: No tokens found for TokenProject warmup for ${chain}`, {
        chain,
        limit,
        source: 'local',
      })
      return
    }

    // ✅ 从本地数据源预取 TokenProject 数据
    const { getTokenProjectData } = await import('../services/tokenProjectService.js')
    const { getTTLByKeySync } = await import('./CacheTTL.js')
    let projectCachedCount = 0
    let redisCachedCount = 0

    // Prefetch TokenProject data in parallel
    const projectCachePromises = tokensToWarmup.map(async (token) => {
      try {
        // ✅ getTokenProjectData 内部优先使用本地数据源（localTokens.json）
        const projectData = await getTokenProjectData(token.chain, token.address)
        if (projectData) {
          // Generate cache key（Token.project 字段级，非 Query 根；仅保留键形状兼容）
          const projectCacheKey = CacheKeys.tokenProject({
            chain: token.chain,
            address: token.address,
          })
          const projectTTL = getTTLByKeySync(projectCacheKey)
          const projectTtlSeconds = msToSeconds(projectTTL)

          // ✅ Store in both Layer1 (memory cache) and Layer3 (Redis) for cross-server sharing
          // Layer1: LRU 内存缓存（快速访问）
          setCached(projectCacheKey, projectData, projectTTL)
          projectCachedCount++

          // Layer3: Redis 缓存（跨服务器共享）
          const redisSuccess = await cacheSet(projectCacheKey, projectData, projectTtlSeconds, true)
          if (redisSuccess) {
            redisCachedCount++
          }

          // ✅ 如果 project 有 tokens 列表，也预热 TokenProject.tokens 缓存（字段级，非 Query 根）
          if (projectData.tokens && projectData.tokens.length > 0) {
            const tokensCacheKey = CacheKeys.tokenProjectTokens({
              chain: token.chain,
              address: token.address,
            })
            const tokensTTL = getTTLByKeySync(tokensCacheKey)
            const tokensTtlSeconds = msToSeconds(tokensTTL)

            // Layer1: LRU 内存缓存
            setCached(tokensCacheKey, projectData.tokens, tokensTTL)

            // Layer3: Redis 缓存
            await cacheSet(tokensCacheKey, projectData.tokens, tokensTtlSeconds, true).catch(() => {
              // Redis 缓存失败不影响整体流程
            })
          }
        }
      } catch (error) {
        // Continue with next token if project data fetch fails
        getLogger().debug(
          `CacheWarmup: Failed to cache TokenProject data for token ${token.address}`,
          {
            error: error instanceof Error ? error.message : String(error),
            source: 'local',
          },
        )
      }
    })

    await Promise.allSettled(projectCachePromises)

    if (projectCachedCount > 0 && redisCachedCount === 0) {
      getLogger().debug(
        `CacheWarmup: TokenProject Redis write count 0 for ${chain} (queue may have been full or direct write failed)`,
        {
          chain,
          projectCachedCount,
          tokensToWarmupLength: tokensToWarmup.length,
          source: 'local',
        },
      )
    }

    getLogger().info(
      `CacheWarmup: Prefetched TokenProject data for ${projectCachedCount} tokens on ${chain} (${redisCachedCount} in Redis)`,
      {
        chain,
        tokensCount: tokensToWarmup.length,
        projectDataCached: projectCachedCount,
        redisCached: redisCachedCount,
        redisSuccessRate:
          projectCachedCount > 0
            ? `${((redisCachedCount / projectCachedCount) * 100).toFixed(1)}%`
            : '0%',
        successRate: `${((projectCachedCount / tokensToWarmup.length) * 100).toFixed(1)}%`,
        source: 'local',
      },
    )
  } catch (error) {
    getLogger().warn(`CacheWarmup: Failed to warmup TokenProject cache for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
      source: 'local',
    })
  }
}

/** 热门 projectId（simple id），预热 TokenProject.tokens 缓存以减少首请耗时 */
export { POPULAR_EXPLORE_PROJECT_IDS as POPULAR_PROJECT_IDS } from '../services/tokenProjectTokensPrefetch.js'

/**
 * 预热 TokenProject.tokens 缓存（热门 projectId）
 * 使用 projectId → tokens 索引 + batch 解析，避免首请时全量 getLocalTokens + filter。
 */
export async function warmupTokenProjectTokensCache(): Promise<void> {
  const { warmupPopularTokenProjectTokensCache } = await import(
    '../services/tokenProjectTokensPrefetch.js'
  )
  await warmupPopularTokenProjectTokensCache()
}

/**
 * Warmup topTokens query cache for a specific chain
 * ✅ 预热 Query topTokens(chain, page, pageSize, orderBy)，参数与 CacheKeyBuilder.topTokens / QueryTopTokensArgs 一致
 */
export async function warmupTopTokensCache(chain: Chain, page = 1, pageSize = 100): Promise<void> {
  try {
    const args: QueryTopTokensArgs = {
      chain,
      page,
      pageSize,
      orderBy: TokenSortableField.Popularity,
    }
    const cacheKey = CacheKeys.query({ field: 'topTokens', ...args })
    const cached = getCached<unknown[]>(cacheKey)
    if (cached && cached.length > 0) {
      getLogger().debug(`CacheWarmup: topTokens already cached for ${chain}, skipping warmup`)
      return
    }
    const tokens = getLocalTokens()
    if (!tokens || tokens.length === 0) {
      setCached(cacheKey, [], CACHE_TTL.TOKEN)
      return
    }
    const chainId = getChainId(chain)
    const chainTokens = tokens
      .filter((t: LocalTokenDataSource) => t.chainId === chainId)
      .slice(0, pageSize)
    const tokenList = chainTokens.map((t: LocalTokenDataSource) => ({
      id: `${chain}:${t.address || t.id?.split(':')[1]}`,
      chain,
      address: t.address || t.id?.split(':')[1],
      symbol: t.symbol,
      name: t.name,
      decimals: t.decimals,
    }))
    setCached(cacheKey, tokenList, CACHE_TTL.TOKEN)
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(`CacheWarmup: Cached topTokens for ${chain}`, { count: tokenList.length })
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupTopTokensCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup token(chain, address) query cache for a single token
 * ✅ 参数与 CacheKeyBuilder.token / QueryTokenArgs 一致；原生变体经 CacheKeys.token 收拢为 Token:CHAIN:
 */
export async function warmupTokenQueryCache(chain: Chain, address: string): Promise<void> {
  try {
    const args: QueryTokenArgs = { chain, address }
    const cacheKey = CacheKeys.query({ field: 'token', ...args })
    if (getCached<unknown>(cacheKey) != null) {
      return
    }
    const { queryTokens } = await import('../services/tokensService.js')
    const contracts: ContractInput[] = [{ chain, address } as ContractInput]
    const result = await queryTokens(contracts, {
      batchSize: 1,
      concurrency: 1,
      enableCache: true,
      cacheTTL: CACHE_TTL.TOKEN,
      useFullQuery: true,
      context: {},
    })
    const tokenData = result?.[0]
    if (tokenData) {
      setCached(cacheKey, tokenData, CACHE_TTL.TOKEN)
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupTokenQueryCache failed for ${chain}:${address}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/** First-screen Query.token chains: native empty-address keys before listen. */
const CRITICAL_TOKEN_QUERY_NATIVE_CHAINS: readonly Chain[] = [
  Chain.Ethereum,
  Chain.Optimism,
  Chain.Arbitrum,
  Chain.Base,
  Chain.Solana,
]

/**
 * Critical Query.token warmup targets (listen-before): natives + majors from ERC20_ADDRESSES.
 * Exported for tests — keeps a single inventory with production warmup.
 */
export function getCriticalTokenQueryWarmupTargets(): Array<{ chain: Chain; address: string }> {
  const seen = new Set<string>()
  const targets: Array<{ chain: Chain; address: string }> = []

  const push = (chain: Chain, address: string): void => {
    const key = CacheKeys.token({ chain, address })
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    targets.push({ chain, address })
  }

  for (const chain of CRITICAL_TOKEN_QUERY_NATIVE_CHAINS) {
    push(chain, '')
  }

  const ethereumUsdc = ERC20_ADDRESSES[Chain.Ethereum]?.[TokenKey.USDC]
  if (ethereumUsdc) {
    push(Chain.Ethereum, ethereumUsdc)
  }

  const baseUsdc = ERC20_ADDRESSES[Chain.Base]?.[TokenKey.USDC_BASE]
  if (baseUsdc) {
    push(Chain.Base, baseUsdc)
  }

  const ethereumUni = ERC20_ADDRESSES[Chain.Ethereum]?.[TokenKey.UNI]
  if (ethereumUni) {
    push(Chain.Ethereum, ethereumUni)
  }

  const ethereumWeth = ERC20_ADDRESSES[Chain.Ethereum]?.[TokenKey.WETH]
  if (ethereumWeth) {
    push(Chain.Ethereum, ethereumWeth)
  }

  return targets
}

/**
 * Warm first-screen Query.token keys before HTTP listen so live traffic does not race cold cache.
 */
export async function warmupCriticalTokenQueryCaches(): Promise<void> {
  const targets = getCriticalTokenQueryWarmupTargets()
  getLogger().info('CacheWarmup: Starting critical Query.token cache warmup', {
    tokensCount: targets.length,
    tokens: targets.slice(0, 12).map((t) => `${t.chain}:${t.address || '(native)'}`),
  })
  await Promise.allSettled(targets.map((t) => warmupTokenQueryCache(t.chain, t.address)))
  getLogger().info('CacheWarmup: Completed critical Query.token cache warmup', {
    tokensCount: targets.length,
  })
}

/**
 * Warmup tokens(contracts) query cache with given contracts
 * ✅ 参数与 CacheKeyBuilder.tokens / QueryTokensArgs 一致
 */
export async function warmupTokensQueryCache(contracts: ContractInput[]): Promise<void> {
  if (!contracts?.length) {
    return
  }
  try {
    const args: QueryTokensArgs = { contracts }
    const cacheKey = CacheKeys.query({ field: 'tokens', ...args })
    const cached = getCached<unknown[]>(cacheKey)
    if (cached && cached.length > 0) {
      return
    }
    const { queryTokens } = await import('../services/tokensService.js')
    const result = await queryTokens(contracts, {
      batchSize: 50,
      concurrency: 5,
      enableCache: true,
      cacheTTL: CACHE_TTL.TOKEN,
      useFullQuery: true,
      context: {},
    })
    if (result?.length) {
      setCached(cacheKey, result, CACHE_TTL.TOKEN)
    }
  } catch (error) {
    getLogger().debug('CacheWarmup: warmupTokensQueryCache failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

function parseAnvilPortFromEnv(): number {
  const rawMainnet = process.env.ANVIL_MAINNET_PORT ?? process.env.ANVIL_PORT
  const parsed = Number.parseInt(String(rawMainnet ?? ''), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 8545
}

function isLocalAnvilForkEnabledForWarmup(): boolean {
  return (
    process.env.REACT_APP_LOCAL_ANVIL_FORK === 'true' ||
    process.env.AUTO_START_LOCAL_RPC_CHAIN === '1' ||
    process.env.AUTO_START_LOCAL_RPC_CHAIN === 'true'
  )
}

/**
 * Seed UR / Permit2 / V4 quoter bytecode on mainnet Anvil when fork is listening.
 * Aligns with apps/web seedLocalMainnetBytecode.ts (see yarn sync:anvil-mainnet-bytecode).
 */
export async function warmupAnvilMainnetBytecodeCache(): Promise<void> {
  if (!isLocalAnvilForkEnabledForWarmup()) {
    return
  }
  const port = parseAnvilPortFromEnv()
  const rpcHttpUrl = `http://127.0.0.1:${port}`
  try {
    const res = await fetch(rpcHttpUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      signal: AbortSignal.timeout(2_500),
    })
    const json = (await res.json()) as { result?: string }
    if (!json?.result) {
      getLogger().debug('CacheWarmup: Anvil not ready, skip bytecode seed', { port })
      return
    }
    const { seedAnvilMainnetBytecodeIfEnabled } = await import(
      '../../utils/seedAnvilMainnetBytecode.js'
    )
    await seedAnvilMainnetBytecodeIfEnabled(rpcHttpUrl, port)
    const { warmupAnvilEip7702TestWalletIfEnabled } = await import(
      '../../utils/warmupAnvilEip7702TestWallet.js'
    )
    await warmupAnvilEip7702TestWalletIfEnabled(rpcHttpUrl, port)
  } catch (error) {
    getLogger().debug('CacheWarmup: warmupAnvilMainnetBytecodeCache skipped', {
      port,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup tokenProjects([]) — swap/positions 首屏常发空 contracts + fallbackPopular
 * ✅ 缓存键与 TokenProjectsQueryResolver / CacheKeyBuilder.tokenProjects 一致
 */
export async function warmupEmptyTokenProjectsQueryCache(): Promise<void> {
  try {
    const cacheKey = CacheKeys.tokenProjects({ contracts: [] })
    const cached = getCached<unknown[]>(cacheKey)
    if (cached && cached.length > 0) {
      return
    }
    const { queryTokenProjects } = await import('../services/tokenProjectsService.js')
    const list = await queryTokenProjects([], {
      fallbackPopularIfEmpty: true,
      enableCache: true,
      cacheTTL: CACHE_TTL.TOKEN_PROJECT,
      context: { source: 'warmupEmptyTokenProjectsQueryCache' },
    })
    if (list.length) {
      setCached(cacheKey, list, CACHE_TTL.TOKEN_PROJECT)
    }
  } catch (error) {
    getLogger().debug('CacheWarmup: warmupEmptyTokenProjectsQueryCache failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * First-screen tokenProjects cache keys the web client actually hits:
 * - `tokenProjects:contracts:` ← contracts: []
 * - `tokenProjects:contracts:ETHEREUM:` ← `{ chain: ETHEREUM }` / `{ chain: ETHEREUM, address: null }`
 *
 * Empty-only warmup does **not** cover the ETHEREUM-native key (different CacheKeyBuilder output).
 * Runs even when `SKIP_CACHE_WARMUP=true` (see index.ts) so local/E2E swap UI avoids cold nested warm.
 */
export async function warmupFirstScreenTokenProjectsQueryCaches(): Promise<void> {
  await warmupEmptyTokenProjectsQueryCache()
  // Mirror FE: omit address or pass null → CacheKeyBuilder keeps empty address segment.
  await warmupTokenProjectsQueryCache([{ chain: Chain.Ethereum } as ContractInput])
}

/**
 * Warmup tokenProjects(contracts) query cache with given contracts
 * ✅ 参数与 CacheKeyBuilder.tokenProjects / QueryTokenProjectsArgs 一致
 */
export async function warmupTokenProjectsQueryCache(contracts: ContractInput[]): Promise<void> {
  if (!contracts?.length) {
    await warmupEmptyTokenProjectsQueryCache()
    return
  }
  try {
    const cacheKey = CacheKeys.tokenProjects({ contracts })
    const cached = getCached<unknown[]>(cacheKey)
    if (cached && cached.length > 0) {
      return
    }
    const { queryTokenProjects } = await import('../services/tokenProjectsService.js')
    const list = await queryTokenProjects(contracts, {
      enableCache: true,
      cacheTTL: CACHE_TTL.TOKEN_PROJECT,
      context: { source: 'warmupTokenProjectsQueryCache' },
    })
    if (list.length) {
      setCached(cacheKey, list, CACHE_TTL.TOKEN_PROJECT)
      const { buildNestedTokensFromProjectIndex } = await import(
        '../services/tokenProjectTokensService.js'
      )
      const { getTTLByKeySync } = await import('./CacheTTL.js')
      for (const project of list) {
        if (!project?.id) {
          continue
        }
        const tokensCacheKey = CacheKeys.tokenProjectTokens({ projectId: project.id })
        if (getCached<unknown[]>(tokensCacheKey)?.length) {
          continue
        }
        if (project.tokens?.length) {
          setCached(tokensCacheKey, project.tokens, getTTLByKeySync(tokensCacheKey))
          continue
        }
        const fromIndex = buildNestedTokensFromProjectIndex(project.id)
        if (fromIndex.length > 0) {
          setCached(tokensCacheKey, fromIndex, getTTLByKeySync(tokensCacheKey))
        }
      }
    }
  } catch (error) {
    getLogger().debug('CacheWarmup: warmupTokenProjectsQueryCache failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup isV3SubgraphStale query cache per chain
 * ✅ 参数与 CacheKeyBuilder.isV3SubgraphStale / QueryIsV3SubgraphStaleArgs 一致
 */
export async function warmupIsV3SubgraphStaleCache(chain: Chain): Promise<void> {
  try {
    if (!AddressValidator.isChainApplicableForV3SubgraphStaleness(chain)) {
      return
    }
    const args: QueryIsV3SubgraphStaleArgs = { chain }
    const cacheKey = CacheKeys.query({ field: 'isV3SubgraphStale', ...args })
    const existing = getCached<boolean>(cacheKey)
    if (existing !== null && existing !== undefined) {
      return
    }
    setCached(cacheKey, false, CACHE_TTL.TOKEN)
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupIsV3SubgraphStaleCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

const DURATION_SECONDS: Record<string, number> = {
  [HistoryDuration.FiveMinute]: 300,
  [HistoryDuration.Hour]: 3600,
  [HistoryDuration.Day]: 86400,
  [HistoryDuration.Week]: 604800,
  [HistoryDuration.Month]: 2592000,
  [HistoryDuration.Year]: 31536000,
}

/**
 * Warmup historicalProtocolVolume query cache per chain by preloading real data from local source.
 * Reduces "historicalProtocolVolume cache MISS" on first request.
 * ✅ 参数与 CacheKeyBuilder.historicalProtocolVolume / QueryHistoricalProtocolVolumeArgs 一致
 */
export async function warmupHistoricalProtocolVolumeCache(
  chain: Chain,
  version: ProtocolVersion = ProtocolVersion.V3,
  duration: HistoryDuration = HistoryDuration.Day,
): Promise<void> {
  try {
    const args: QueryHistoricalProtocolVolumeArgs = { chain, version, duration }
    const cacheKey = CacheKeys.query({ field: 'historicalProtocolVolume', ...args })
    if (getCached<unknown>(cacheKey) != null) {
      return
    }

    const protocolStats = getHistoricalProtocolStatsByChain(chain)
    if (!protocolStats || !Array.isArray(protocolStats) || protocolStats.length === 0) {
      setCached(cacheKey, [], CACHE_TTL.SUBGRAPH_META)
      return
    }

    const versionKey = version.toLowerCase() as 'v2' | 'v3' | 'v4'
    const durationSeconds = DURATION_SECONDS[duration] ?? 2592000
    const now = getCurrentUnixTimestamp()
    const volumeDataPoints = protocolStats
      .map((point) => {
        if (
          !point ||
          typeof point !== 'object' ||
          !('volume' in point) ||
          !('timestamp' in point)
        ) {
          return null
        }
        const volumeObj = (point as { volume?: { v2?: number; v3?: number; v4?: number } }).volume
        const volumeValue = volumeObj?.[versionKey]
        if (
          volumeValue === undefined ||
          volumeValue === null ||
          isNaN(volumeValue) ||
          !isFinite(volumeValue) ||
          volumeValue < 0
        ) {
          return null
        }
        let timestamp =
          typeof (point as { timestamp?: number }).timestamp === 'number'
            ? (point as { timestamp: number }).timestamp
            : parseInt(String((point as { timestamp?: unknown }).timestamp || 0), 10)
        if (timestamp > 1e12) {
          timestamp = Math.floor(timestamp / 1000)
        }
        if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
          return null
        }
        return {
          timestamp,
          value: volumeValue,
          currency: ((point as { currency?: string }).currency &&
          typeof (point as { currency?: string }).currency === 'string'
            ? String((point as { currency: string }).currency).toUpperCase()
            : 'USD') as Currency,
        }
      })
      .filter(
        (item): item is { timestamp: number; value: number; currency: Currency } => item !== null,
      )

    const filteredData = volumeDataPoints.filter(
      (point) => point.timestamp >= now - durationSeconds,
    )
    if (filteredData.length === 0) {
      setCached(cacheKey, [], CACHE_TTL.SUBGRAPH_META)
      return
    }
    filteredData.sort((a, b) => a.timestamp - b.timestamp)

    const transformedResult = filteredData.map((item, index) => ({
      id: `protocol_volume_${chain}_${version}_${item.timestamp}_${index}`,
      timestamp: item.timestamp,
      value: item.value,
      currency: (item.currency || CurrencyEnum.Usd) as Currency,
      __typename: GraphQLTypename.TimestampedAmount,
    }))

    setCached(cacheKey, transformedResult, CACHE_TTL.SUBGRAPH_META)
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupHistoricalProtocolVolumeCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup dailyProtocolTvl query cache per chain
 * ✅ 参数与 CacheKeyBuilder.dailyProtocolTvl / QueryDailyProtocolTvlArgs 一致
 */
export async function warmupDailyProtocolTvlCache(
  chain: Chain,
  version: ProtocolVersion = ProtocolVersion.V3,
): Promise<void> {
  try {
    const args: QueryDailyProtocolTvlArgs = { chain, version }
    const cacheKey = CacheKeys.query({ field: 'dailyProtocolTvl', ...args })
    if (getCached<unknown>(cacheKey) != null) {
      return
    }
    setCached(cacheKey, [], CACHE_TTL.TOKEN)
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupDailyProtocolTvlCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup v3PoolsForTokenPair query cache from top pools (extract token pairs)
 * ✅ 参数与 CacheKeyBuilder.v3PoolsForTokenPair / QueryV3PoolsForTokenPairArgs 一致
 */
export async function warmupV3PoolsForTokenPairCache(chain: Chain, maxPairs = 5): Promise<void> {
  try {
    const localPools = getLocalPoolsByChainId(getChainId(chain))
    if (!localPools?.length) {
      return
    }
    const v3Pools = localPools
      .filter((p: LocalPoolDataSource) => p.protocolVersion === ProtocolVersion.V3)
      .slice(0, maxPairs * 2)
    const seen = new Set<string>()
    for (const pool of v3Pools) {
      const t0 = pool.token0?.id?.split(':')[1] || pool.token0?.address
      const t1 = pool.token1?.id?.split(':')[1] || pool.token1?.address
      if (!t0 || !t1) {
        continue
      }
      const key = [t0, t1].sort().join(':')
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      if (seen.size > maxPairs) {
        break
      }
      const args: QueryV3PoolsForTokenPairArgs = { chain, token0: t0, token1: t1 }
      const cacheKey = CacheKeys.query({ field: 'v3PoolsForTokenPair', ...args })
      if (getCached<unknown[]>(cacheKey) != null) {
        continue
      }
      setCached(cacheKey, [], CACHE_TTL.POOL_LIST)
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupV3PoolsForTokenPairCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup v4PoolsForTokenPair query cache from top pools (extract token pairs)
 * ✅ 参数与 CacheKeyBuilder.v4PoolsForTokenPair / QueryV4PoolsForTokenPairArgs 一致
 */
export async function warmupV4PoolsForTokenPairCache(chain: Chain, maxPairs = 5): Promise<void> {
  try {
    const localPools = getLocalPoolsByChainId(getChainId(chain))
    if (!localPools?.length) {
      return
    }
    const v4Pools = localPools
      .filter((p: LocalPoolDataSource) => p.protocolVersion === ProtocolVersion.V4)
      .slice(0, maxPairs * 2)
    const seen = new Set<string>()
    for (const pool of v4Pools) {
      const t0 = pool.token0?.id?.split(':')[1] || pool.token0?.address
      const t1 = pool.token1?.id?.split(':')[1] || pool.token1?.address
      if (!t0 || !t1) {
        continue
      }
      const key = [t0, t1].sort().join(':')
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      if (seen.size > maxPairs) {
        break
      }
      const args: QueryV4PoolsForTokenPairArgs = { chain, token0: t0, token1: t1 }
      const cacheKey = CacheKeys.query({ field: 'v4PoolsForTokenPair', ...args })
      if (getCached<unknown[]>(cacheKey) != null) {
        continue
      }
      setCached(cacheKey, [], CACHE_TTL.POOL_LIST)
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupV4PoolsForTokenPairCache failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * 所有实际定义的 Currency（与 schema enum Currency 一致），供 convert / exchangeRate 预热复用
 */
const ALL_CURRENCIES = Object.values(Currency) as Currency[]

/**
 * convert 预热条目：根据实际定义的 Currency 自动生成（与 EXCHANGE_RATE_WARMUP 一致，随枚举扩展自动覆盖）
 * - 每条为 QueryConvertArgs：fromAmount: { currency, value: 1 }, toCurrency
 * - USD 1 → 所有其它货币；所有其它货币 1 → USD（与前端 useConvertQuery / conversion 语义一致）
 */
const CONVERT_WARMUP_ENTRIES: QueryConvertArgs[] = (() => {
  const entries: QueryConvertArgs[] = []
  for (const c of ALL_CURRENCIES) {
    if (c !== Currency.Usd) {
      entries.push({ fromAmount: { currency: Currency.Usd, value: 1 }, toCurrency: c })
      entries.push({ fromAmount: { currency: c, value: 1 }, toCurrency: Currency.Usd })
    }
  }
  return entries
})()

/**
 * 所有实际定义的汇率对：USD 与其它所有 Currency 的双向（复用 ALL_CURRENCIES，与 getExchangeRate 使用同一 key/TTL）
 */
const EXCHANGE_RATE_WARMUP_PAIRS: Array<{ from: Currency; to: Currency }> = (() => {
  const pairs: Array<{ from: Currency; to: Currency }> = []
  for (const c of ALL_CURRENCIES) {
    if (c === Currency.Usd) {
      continue
    }
    pairs.push({ from: Currency.Usd, to: c })
    pairs.push({ from: c, to: Currency.Usd })
  }
  return pairs
})()

/**
 * 预热 currency:ETH 缓存（ETH 价格）：供 convert / convertUsingDerivedETHAndBundle 使用
 * - key: CacheKeyBuilder.CURRENCY_ETH_BUNDLE_KEY（currency:ETH，与 schema Currency(ETH)、前端 address: 'ETH' 对齐）
 * - TTL: CacheTTL.BUNDLE（默认 5 分钟，currencyServiceConfig 可 env 覆盖）
 * - 必须在 convert 预热前执行，确保 convert 的 derivedETH 路径可命中 bundle
 */
export async function warmupBundleCache(): Promise<void> {
  try {
    const { getBundle } = await import('../services/currencyService.js')
    const bundle = await getBundle()
    if (bundle?.ethPriceUSD) {
      getLogger().debug('CacheWarmup: currency:ETH warmed', { ethPriceUSD: bundle.ethPriceUSD })
    } else {
      getLogger().debug('CacheWarmup: warmupBundleCache skipped (no local ETH price)')
    }
  } catch (e) {
    getLogger().debug('CacheWarmup: warmupBundleCache failed', {
      error: e instanceof Error ? e.message : String(e),
    })
  }
}

/**
 * Quote-critical price caches (currency:ETH bundle + exchange rates).
 * USD spot quotes and convert derivedETH paths depend on this; run before accepting traffic or parallel warmup.
 * Idempotent — cache SET is skipped when entries are still valid.
 */
export async function warmupCriticalQuotePriceCaches(): Promise<void> {
  const startMs = getCurrentTimestamp()
  await warmupBundleCache()
  await warmupExchangeRateCache()
  getLogger().info('CacheWarmup: critical quote price caches ready', {
    durationMs: getCurrentTimestamp() - startMs,
  })
}

/**
 * First-screen GraphQL + fiat paths — await before HTTP listen so live traffic does not race cold cache.
 * Includes quote prices, convert, empty tokenProjects fallback, and periodic currency refresh.
 */
export async function warmupCriticalGraphQLCachesBeforeListen(): Promise<void> {
  const startMs = getCurrentTimestamp()
  const { warmupLocalTokensCacheOnStartup } = await import('../services/localDataService.js')
  warmupLocalTokensCacheOnStartup()
  await warmupCriticalQuotePriceCaches()
  await warmupConvertCache()
  await warmupFirstScreenTokenProjectsQueryCaches()
  await warmupCriticalTokenQueryCaches()
  await warmupCriticalTokenChartCaches()
  startPeriodicBundleWarmup()
  getLogger().info('CacheWarmup: critical GraphQL caches ready before listen', {
    durationMs: getCurrentTimestamp() - startMs,
  })
}

/** currency:ETH TTL 默认 5 分钟；定时刷新间隔取 TTL 的 80%，在过期前刷新，避免 Cache MISS (expired) */
const BUNDLE_TTL_MS = 5 * 60 * 1000
const PERIODIC_BUNDLE_WARMUP_INTERVAL_MS = Math.floor(BUNDLE_TTL_MS * 0.8)

let periodicBundleWarmupTimer: ReturnType<typeof setInterval> | null = null

/**
 * 停止 currency:ETH 周期刷新（与 `startPeriodicBundleWarmup` 成对；优雅退出 / 单测应调用）。
 */
export function stopPeriodicBundleWarmup(): void {
  if (periodicBundleWarmupTimer != null) {
    clearInterval(periodicBundleWarmupTimer)
    periodicBundleWarmupTimer = null
    getLogger().debug('CacheWarmup: stopped periodic currency:ETH warmup')
  }
}

/**
 * 启动 currency:ETH 定时刷新：在 TTL 过期前定期重新预热，避免“预热只在启动一次、5 分钟后过期”导致的 Cache MISS (expired)。
 * 应在 warmupOnStartup 完成后调用（启动时已预热一次，此后每 ~4 分钟刷新一次）。
 * 幂等：已启动时再次调用直接返回；需重启时先 `stopPeriodicBundleWarmup()`。
 */
export function startPeriodicBundleWarmup(): void {
  if (periodicBundleWarmupTimer != null) {
    return
  }
  periodicBundleWarmupTimer = setInterval(() => {
    void warmupBundleCache()
    void warmupExchangeRateCache()
  }, PERIODIC_BUNDLE_WARMUP_INTERVAL_MS)
  getLogger().debug('CacheWarmup: started periodic currency:ETH warmup', {
    intervalMs: PERIODIC_BUNDLE_WARMUP_INTERVAL_MS,
    intervalMinutes: (PERIODIC_BUNDLE_WARMUP_INTERVAL_MS / 60000).toFixed(1),
  })
}

/**
 * 预热 exchangeRate 缓存：与 currencyService.getExchangeRate 实现一致
 * - key：CacheKeys.exchangeRate({ fromCurrency, toCurrency })
 * - TTL：getTTLByKeySync(cacheKey) → CACHE_TTL.EXCHANGE_RATE
 * - 通过调用 convertCurrency 触发 getExchangeRate，由 getExchangeRate 内部 getCached/setCached
 * Conversion Proxy 的货币换算与 convert 的法币路径会命中同一缓存
 */
export async function warmupExchangeRateCache(): Promise<void> {
  const { convertCurrency } = await import('../services/currencyService.js')
  for (const { from, to } of EXCHANGE_RATE_WARMUP_PAIRS) {
    const cacheKey = CacheKeys.exchangeRate({ fromCurrency: from, toCurrency: to })
    if (getCached<unknown>(cacheKey) != null) {
      continue
    }
    try {
      await convertCurrency({ currency: from, value: 1 }, to)
      getLogger().debug('CacheWarmup: exchangeRate cache warmed', { from, to })
    } catch (e) {
      getLogger().debug('CacheWarmup: warmupExchangeRateCache entry failed', {
        from,
        to,
        error: e instanceof Error ? e.message : String(e),
      })
    }
  }
}

/**
 * 预热 convert 缓存：对常用货币对执行实际换算并写入缓存，请求时 getCachedForResolvedField / getCached 可命中。
 * 与 QueryResolver.convert、CacheKeyBuilder.convert、CacheTTL.CONVERT 一致：
 * - key：CacheKeys.query({ field: 'convert', fromAmount, toCurrency })
 * - TTL：CACHE_TTL.CONVERT（与 CacheTTL.CONVERT 统一，5 分钟）
 * - 仅当 result 有效时写入缓存，result 为 null 时不写（与 resolver 抛 PRICE_NOT_AVAILABLE 一致）
 */
export async function warmupConvertCache(): Promise<void> {
  const { convertUsingDerivedETHAndBundle } = await import('../services/convertDataApiService.js')
  const convertTtl = CACHE_TTL.CONVERT
  for (const args of CONVERT_WARMUP_ENTRIES) {
    try {
      const cacheKey = CacheKeys.query({ field: 'convert', ...args })
      if (getCached<unknown>(cacheKey) != null) {
        continue
      }
      const { fromAmount, toCurrency } = args
      const result = await convertUsingDerivedETHAndBundle({
        fromAmount: {
          currency: fromAmount.currency,
          value: fromAmount.value,
          chain: (fromAmount as { chain?: Chain }).chain,
          address: (fromAmount as { address?: string | null }).address,
        },
        toCurrency,
      })
      if (result == null || !Number.isFinite(result.value)) {
        continue
      }
      const amount = {
        id: `convert_${fromAmount.currency}_${result.currency}_${fromAmount.value}`,
        value: result.value,
        currency: result.currency,
        __typename: GraphQLTypename.Amount,
      }
      setCached(cacheKey, amount, convertTtl)
      getLogger().debug('CacheWarmup: convert cache warmed', {
        cacheKey,
        from: fromAmount.currency,
        to: toCurrency,
        value: result.value,
      })
    } catch (e) {
      getLogger().debug('CacheWarmup: warmupConvertCache entry failed', {
        args,
        error: e instanceof Error ? e.message : String(e),
      })
    }
  }
}

/**
 * Warmup convert / searchTokens / portfolios / topCollections / nft* / transactionNotification with default key shape (no local data; stub to align with SUPPORTED_QUERY_FIELD_KEYS)
 * ✅ convert 由 warmupConvertCache() 预热真实结果，此处不再写 convert stub
 * ✅ 全部使用与 CacheKeyBuilder 一致的 Query*Args，仅 Query 根级别
 */
export async function warmupQueryFieldStubCaches(chain: Chain): Promise<void> {
  try {
    const stubTtl = CACHE_TTL.TOKEN
    const placeholderAddress = NATIVE_ADDRESS_FOR_TRADING_API

    const searchArgs: QuerySearchTokensArgs = { searchQuery: ' ', chains: [chain] }
    const searchKey = CacheKeys.query({ field: 'searchTokens', ...searchArgs })
    if (getCached<unknown>(searchKey) === null) {
      setCached(searchKey, [], stubTtl)
    }

    const portfoliosArgs: QueryPortfoliosArgs = { ownerAddresses: [placeholderAddress] }
    const portfoliosKey = CacheKeys.query({ field: 'portfolios', ...portfoliosArgs })
    if (getCached<unknown>(portfoliosKey) === null) {
      setCached(portfoliosKey, [], stubTtl)
    }

    const topCollArgs: QueryTopCollectionsArgs = { first: 20 }
    const topCollKey = CacheKeys.query({ field: 'topCollections', ...topCollArgs })
    if (getCached<unknown>(topCollKey) === null) {
      setCached(topCollKey, { edges: [], pageInfo: {} }, stubTtl)
    }

    const nftAssetsArgs: QueryNftAssetsArgs = { chain, address: placeholderAddress }
    const nftAssetsKey = CacheKeys.query({ field: 'nftAssets', ...nftAssetsArgs })
    if (getCached<unknown>(nftAssetsKey) === null) {
      setCached(nftAssetsKey, { edges: [], pageInfo: {} }, stubTtl)
    }

    const nftBalancesArgs: QueryNftBalancesArgs = { ownerAddress: placeholderAddress }
    const nftBalancesKey = CacheKeys.query({ field: 'nftBalances', ...nftBalancesArgs })
    if (getCached<unknown>(nftBalancesKey) === null) {
      setCached(nftBalancesKey, { edges: [], pageInfo: {} }, stubTtl)
    }

    const nftRouteArgs: QueryNftRouteArgs = {
      chain,
      senderAddress: placeholderAddress,
      nftTrades: [],
      tokenTrades: [],
    }
    const nftRouteKey = CacheKeys.query({ field: 'nftRoute', ...nftRouteArgs })
    if (getCached<unknown>(nftRouteKey) === null) {
      setCached(nftRouteKey, null, stubTtl)
    }

    const nftCollBalArgs: QueryNftCollectionBalancesArgs = {
      chain,
      ownerAddress: placeholderAddress,
    }
    const nftCollBalKey = CacheKeys.query({ field: 'nftCollectionBalances', ...nftCollBalArgs })
    if (getCached<unknown>(nftCollBalKey) === null) {
      setCached(nftCollBalKey, { edges: [], pageInfo: {} }, stubTtl)
    }

    const txNotifArgs: QueryTransactionNotificationArgs = {
      chain,
      address: placeholderAddress,
      transactionHash: NATIVE_ADDRESS_FOR_TRADING_API,
      isBridging: false,
    }
    const txNotifKey = CacheKeys.query({ field: 'transactionNotification', ...txNotifArgs })
    if (getCached<unknown>(txNotifKey) === null) {
      setCached(txNotifKey, null, stubTtl)
    }

    const nftCollArgs: QueryNftCollectionsArgs = { chain }
    const nftCollKey = CacheKeys.query({ field: 'nftCollections', ...nftCollArgs })
    if (getCached<unknown>(nftCollKey) === null) {
      setCached(nftCollKey, { edges: [], pageInfo: {} }, stubTtl)
    }

    const nftActArgs: QueryNftActivityArgs = { chain }
    const nftActKey = CacheKeys.query({ field: 'nftActivity', ...nftActArgs })
    if (getCached<unknown>(nftActKey) === null) {
      setCached(nftActKey, { edges: [], pageInfo: {} }, stubTtl)
    }
  } catch (error) {
    getLogger().debug(`CacheWarmup: warmupQueryFieldStubCaches failed for ${chain}`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Warmup cache on backend startup (optional, can be called manually)
 * ✅ 统一从本地数据源获取数据
 * 🎯 根据前端实际使用频率和配置文件优化预热策略
 *
 * 前端高频查询优先级：
 * 1. Token, TokenProjects, TopTokens (最高优先级)
 * 2. TopV3Pools, TopV4Pools, TopV2Pairs (高优先级)
 * 3. Transactions (中优先级，可配置)
 * 4. Token FeeData (中优先级，可配置)
 *
 * @param startupOptions - 程序级跳过 DNS / ExploreStats / Swappable / 周期 bundle（与 `WARMUP_*` env 叠加；适合单测与受控环境）
 */
export async function warmupOnStartup(startupOptions?: WarmupOnStartupOptions): Promise<void> {
  try {
    // ✅ USD spot quote / convert: bundle + ETH↔USD exchange rates before parallel warmup races live traffic
    await warmupCriticalQuotePriceCaches()

    // ✅ 等待 Redis 就绪，使 Layer3 预热数据尽量写入 Redis（最多等 15 秒，超时则继续用内存）
    const warmupRedisTimeout = getEnvNumber('WARMUP_REDIS_WAIT_TIMEOUT_MS', 15000)
    const redisReady = await waitForRedisReady({
      timeoutMs: warmupRedisTimeout,
      pollIntervalMs: 300,
    })
    if (redisReady) {
      getLogger().debug('CacheWarmup: Redis ready, Layer3 warmup data will be written to Redis')
    } else {
      getLogger().debug(
        'CacheWarmup: Redis not ready within timeout, Layer3 warmup data will use memory fallback',
      )
      process.env.REDIS_WARMUP_GATE_CLOSED = 'true'
    }

    // ✅ 从本地 Warmup 配置获取预热参数（避免直接依赖 unified-cache-config）
    const warmupConfig = DEFAULT_WARMUP_CONFIG
    const standardConfig = warmupConfig.standard

    // ✅ 根据配置文件确定要预热的链
    // - 当 standard.includeAllChains 为 true 时，使用 SUPPORTED_CHAINS_FOR_LOCAL_DATA（完全由 validation/chainAddresses 驱动）
    // - 否则仅预热核心主网链，启动更快
    const defaultMainnetChains: Chain[] = [...Array.from(SUPPORTED_CHAINS_FOR_LOCAL_DATA)]
    const mainnetChains: readonly Chain[] =
      standardConfig.includeAllChains === true
        ? [...Array.from(SUPPORTED_CHAINS_FOR_LOCAL_DATA)]
        : defaultMainnetChains

    // ✅ 根据配置确定预热数量限制（减少启动时间）
    const poolLimit = getEnvNumber('WARMUP_POOL_LIMIT', 10) // 默认10个，减少启动时间
    const tokenLimit = standardConfig.maxTokens || 100 // 使用本地配置中的最大代币数（默认 100，覆盖更多 tokenProjects 中的 Token.market，减少 cache MISS）
    const transactionLimit = getEnvNumber('WARMUP_TRANSACTION_LIMIT', 15) // 默认15条，减少启动时间

    const startTime = getCurrentTimestamp()

    const warmupProfile = getWarmupProfile()
    const isMinimalWarmup = warmupProfile === 'minimal'

    getLogger().info('CacheWarmup: Starting optimized startup cache warmup', {
      warmupProfile,
      chains: mainnetChains,
      poolLimit,
      tokenLimit,
      transactionLimit,
      source: 'local',
      note: isMinimalWarmup
        ? 'WARMUP_PROFILE=minimal: core paths only; ExploreStats ALL_NETWORKS still warms by default (WARMUP_EXPLORE_STATS_ON_START=false to skip). Default profile is standard.'
        : 'WARMUP_PROFILE=standard: full warmup (default), includes ExploreStats ALL_NETWORKS',
    })

    // Warmup all pool types and transactions in parallel
    const warmupPromises: Array<Promise<void> & { taskName?: string; priority?: number }> = []
    const taskResults: Array<{ task: string; status: 'fulfilled' | 'rejected'; error?: string }> =
      []

    // ✅ 优先级0: DNS 缓存预热（图片/CDN；minimal 默认跳过，设 WARMUP_DNS_ENABLED=true 可开启；startupOptions.skipDns 强制跳过）
    if (
      !startupOptions?.skipDns &&
      (!isMinimalWarmup || getEnvBoolean('WARMUP_DNS_ENABLED', false))
    ) {
      try {
        const dnsWarmupTask = warmupDnsCache()
        ;(dnsWarmupTask as Promise<void> & { taskName?: string; priority?: number }).taskName =
          'DNS'
        ;(dnsWarmupTask as Promise<void> & { taskName?: string; priority?: number }).priority = 0
        warmupPromises.push(dnsWarmupTask)
      } catch (error) {
        getLogger().warn('CacheWarmup: Failed to initialize DNS warmup task (non-critical)', {
          error: error instanceof Error ? error.message : String(error),
          note: 'DNS warmup will be skipped. System will still work normally.',
        })
      }
    }

    // ✅ 优先级1: ExploreStats ALL_NETWORKS（重；minimal 下默认仍跑，可用 WARMUP_EXPLORE_STATS_ON_START=false 跳过；startupOptions.skipExploreStats 强制跳过）
    if (
      !startupOptions?.skipExploreStats &&
      (!isMinimalWarmup || getEnvBoolean('WARMUP_EXPLORE_STATS_ON_START', true))
    ) {
      try {
        const exploreStatsTask = warmupExploreStatsCache()
        ;(exploreStatsTask as Promise<void> & { taskName?: string; priority?: number }).taskName =
          'ExploreStats'
        ;(exploreStatsTask as Promise<void> & { taskName?: string; priority?: number }).priority = 1
        warmupPromises.push(exploreStatsTask)
      } catch (error) {
        getLogger().warn(
          'CacheWarmup: Failed to initialize ExploreStats warmup task (non-critical)',
          {
            error: error instanceof Error ? error.message : String(error),
          },
        )
      }
    }

    // ✅ 优先级1: Swappable Tokens（Trading API 每链原生 tokenIn 列表；startupOptions.skipSwappableTokens 强制跳过）
    if (!startupOptions?.skipSwappableTokens) {
      try {
        const swappableTokensTask = warmupSwappableTokensCache({
          chains: [...Array.from(mainnetChains)],
        })
        ;(
          swappableTokensTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = 'SwappableTokens'
        ;(
          swappableTokensTask as Promise<void> & { taskName?: string; priority?: number }
        ).priority = 1
        warmupPromises.push(swappableTokensTask)
      } catch (error) {
        getLogger().warn(
          'CacheWarmup: Failed to initialize SwappableTokens warmup task (non-critical)',
          {
            error: error instanceof Error ? error.message : String(error),
          },
        )
      }
    }

    // ✅ 优先级1: Multihop graph pool cache（quote 首包；minimal + standard 均预热 swap 热链）
    try {
      const graphPoolTask = import('../../services/quoteService.multihop.js').then(
        ({ warmupGraphPoolCache, DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS }) =>
          warmupGraphPoolCache(DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS),
      )
      ;(graphPoolTask as Promise<void> & { taskName?: string; priority?: number }).taskName =
        'GraphPoolCache'
      ;(graphPoolTask as Promise<void> & { taskName?: string; priority?: number }).priority = 1
      warmupPromises.push(graphPoolTask)
    } catch (error) {
      getLogger().warn('CacheWarmup: Failed to initialize GraphPool cache warmup (non-critical)', {
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // ✅ 优先级1: Anvil mainnet bytecode seed（UR/Permit2/V4 quoter；与 seedLocalMainnetBytecode 对齐）
    try {
      const anvilBytecodeTask = warmupAnvilMainnetBytecodeCache()
      ;(anvilBytecodeTask as Promise<void> & { taskName?: string; priority?: number }).taskName =
        'AnvilMainnetBytecode'
      ;(anvilBytecodeTask as Promise<void> & { taskName?: string; priority?: number }).priority = 1
      warmupPromises.push(anvilBytecodeTask)
    } catch (error) {
      getLogger().warn('CacheWarmup: Failed to initialize Anvil bytecode warmup (non-critical)', {
        error: error instanceof Error ? error.message : String(error),
      })
    }

    // ✅ 优先级1: 首屏 tokenProjects（空 contracts + ETHEREUM native；minimal + standard）
    try {
      const firstScreenTokenProjectsTask = warmupFirstScreenTokenProjectsQueryCaches()
      ;(
        firstScreenTokenProjectsTask as Promise<void> & { taskName?: string; priority?: number }
      ).taskName = 'FirstScreenTokenProjectsQuery'
      ;(
        firstScreenTokenProjectsTask as Promise<void> & { taskName?: string; priority?: number }
      ).priority = 1
      warmupPromises.push(firstScreenTokenProjectsTask)
    } catch (error) {
      getLogger().warn(
        'CacheWarmup: Failed to initialize first-screen tokenProjects warmup (non-critical)',
        {
          error: error instanceof Error ? error.message : String(error),
        },
      )
    }

    // ✅ 优先级1: 热门代币 + 全量 ERC20 tokens/tokenProjects（重；minimal 跳过）
    if (!isMinimalWarmup && warmupConfig.commonTokens?.enabled !== false) {
      const popularTokensTask = warmupPopularTokensCache()
      ;(popularTokensTask as Promise<void> & { taskName?: string; priority?: number }).taskName =
        'PopularTokens'
      ;(popularTokensTask as Promise<void> & { taskName?: string; priority?: number }).priority = 1
      warmupPromises.push(popularTokensTask)

      // ✅ 预热 tokens(contracts) 与 tokenProjects(contracts)（与 SUPPORTED_QUERY_FIELD_KEYS 对齐）
      const tokenConfig = warmupConfig.commonTokens?.tokens
      if (tokenConfig && Object.keys(tokenConfig).length > 0) {
        const contracts: ContractInput[] = []
        for (const [chainStr, tokens] of Object.entries(tokenConfig)) {
          const chain = chainStr as Chain
          for (const t of tokens) {
            try {
              contracts.push({
                chain: AddressValidator.validateChain(chain, 'chain'),
                address: t.address,
              } as ContractInput)
            } catch {
              // skip invalid chain
            }
          }
        }
        if (contracts.length > 0) {
          const tokensQueryTask = warmupTokensQueryCache(contracts)
          ;(tokensQueryTask as Promise<void> & { taskName?: string; priority?: number }).taskName =
            'TokensQuery'
          ;(
            tokensQueryTask as Promise<void> & { taskName?: string; priority?: number }
          ).priority = 1
          warmupPromises.push(tokensQueryTask)
          const tokenProjectsQueryTask = warmupTokenProjectsQueryCache(contracts)
          ;(
            tokenProjectsQueryTask as Promise<void> & { taskName?: string; priority?: number }
          ).taskName = 'TokenProjectsQuery'
          ;(
            tokenProjectsQueryTask as Promise<void> & { taskName?: string; priority?: number }
          ).priority = 1
          warmupPromises.push(tokenProjectsQueryTask)
        }
      }
      // ✅ 预热 TokenProject.tokens（热门 projectId：eth/btc/usdc 等，减少首请 1112ms 慢查询）
      const tokenProjectTokensTask = warmupTokenProjectTokensCache()
      ;(
        tokenProjectTokensTask as Promise<void> & { taskName?: string; priority?: number }
      ).taskName = 'TokenProjectTokens'
      ;(
        tokenProjectTokensTask as Promise<void> & { taskName?: string; priority?: number }
      ).priority = 1
      warmupPromises.push(tokenProjectTokensTask)
    }

    // ✅ 优先级2: convert 预热（bundle + exchangeRate 已在 warmupCriticalQuotePriceCaches 中顺序完成）
    const convertTask = warmupConvertCache()
    ;(convertTask as Promise<void> & { taskName?: string; priority?: number }).taskName = 'Convert'
    ;(convertTask as Promise<void> & { taskName?: string; priority?: number }).priority = 2
    warmupPromises.push(convertTask)

    // ✅ 优先级3: TokenProject 按链顺序预热（minimal 跳过）
    if (!isMinimalWarmup) {
      const TOKEN_PROJECT_CHAIN_DELAY_MS = 300 // 链与链之间短延迟，减轻 Redis 写入突发
      const tokenProjectSequentialTask = (async (): Promise<void> => {
        for (let i = 0; i < mainnetChains.length; i++) {
          if (i > 0) {
            await new Promise((r) => setTimeout(r, TOKEN_PROJECT_CHAIN_DELAY_MS))
          }
          await warmupTokenProjectCache(mainnetChains[i], tokenLimit)
        }
      })()
      ;(
        tokenProjectSequentialTask as Promise<void> & { taskName?: string; priority?: number }
      ).taskName = 'TokenProjectSequential'
      ;(
        tokenProjectSequentialTask as Promise<void> & { taskName?: string; priority?: number }
      ).priority = 3
      warmupPromises.push(tokenProjectSequentialTask)
    }

    // ✅ 按优先级分组预热任务
    for (const chain of mainnetChains) {
      // ✅ 优先级2: Pool 数据（高频查询，首页需要）
      // V3 Pools (最高频)
      const poolV3Task = warmupTopPoolsCache(chain, poolLimit)
      ;(
        poolV3Task as Promise<void> & { taskName?: string; priority?: number }
      ).taskName = `V3Pools-${chain}`
      ;(poolV3Task as Promise<void> & { taskName?: string; priority?: number }).priority = 2
      warmupPromises.push(poolV3Task)

      if (!isMinimalWarmup) {
        // ✅ 预热单个 v3Pool 查询缓存（v3Pool(chain: Chain!, address: String!): V3Pool）
        const v3PoolTask = warmupV3PoolCache(chain, poolLimit)
        ;(
          v3PoolTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `V3Pool-${chain}`
        ;(v3PoolTask as Promise<void> & { taskName?: string; priority?: number }).priority = 2
        warmupPromises.push(v3PoolTask)

        // V4 Pools (高频)
        const poolV4Task = warmupTopV4PoolsCache(chain, poolLimit)
        ;(
          poolV4Task as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `V4Pools-${chain}`
        ;(poolV4Task as Promise<void> & { taskName?: string; priority?: number }).priority = 2
        warmupPromises.push(poolV4Task)

        // ✅ 预热单个 v4Pool 查询缓存（v4Pool(chain: Chain!, poolId: String!): V4Pool）
        const v4PoolTask = warmupV4PoolCache(chain, poolLimit)
        ;(
          v4PoolTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `V4Pool-${chain}`
        ;(v4PoolTask as Promise<void> & { taskName?: string; priority?: number }).priority = 2
        warmupPromises.push(v4PoolTask)

        // ✅ ConnectRPC GetPool：`getPool:…` 与 getPoolService 一致（本地 top N V3/V4，与 v3Pool/v4Pool 同源列表）
        const shouldWarmupConnectGetPool = getEnvBoolean('WARMUP_CONNECT_GET_POOL_ENABLED', true)
        if (shouldWarmupConnectGetPool) {
          const connectGetPoolTask = warmupConnectRpcGetPoolCache(chain, poolLimit)
          ;(
            connectGetPoolTask as Promise<void> & { taskName?: string; priority?: number }
          ).taskName = `ConnectGetPool-${chain}`
          ;(
            connectGetPoolTask as Promise<void> & { taskName?: string; priority?: number }
          ).priority = 2
          warmupPromises.push(connectGetPoolTask)
        }

        // V2 Pairs (中频)
        const poolV2Task = warmupTopV2PairsCache(chain, poolLimit)
        ;(
          poolV2Task as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `V2Pairs-${chain}`
        ;(poolV2Task as Promise<void> & { taskName?: string; priority?: number }).priority = 3
        warmupPromises.push(poolV2Task)

        // ✅ 预热单个 v2Pair 查询缓存（v2Pair(chain: Chain!, address: String!): V2Pair）
        const v2PairTask = warmupV2PairCache(chain, poolLimit)
        ;(
          v2PairTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `V2Pair-${chain}`
        ;(v2PairTask as Promise<void> & { taskName?: string; priority?: number }).priority = 3
        warmupPromises.push(v2PairTask)
      }

      // ✅ 优先级3: Query 根 tokens/token（tokenProjects 由 warmupTokenProjectsQueryCache 在 commonTokens 中预热）
      // Tokens (高频，Query 根 tokens(contracts))
      const tokensTask = warmupTokenCache(chain, tokenLimit)
      ;(
        tokensTask as Promise<void> & { taskName?: string; priority?: number }
      ).taskName = `Tokens-${chain}`
      ;(tokensTask as Promise<void> & { taskName?: string; priority?: number }).priority = 3
      warmupPromises.push(tokensTask)

      if (!isMinimalWarmup) {
        // ✅ 优先级3: Token 字段级预热（minimal 跳过；可用 WARMUP_FEE_DATA_ENABLED 单独关 feeData）
        if (getEnvBoolean('WARMUP_FEE_DATA_ENABLED', true)) {
          const tokenFeeDataTask = warmupTokenFeeDataCache(chain)
          ;(
            tokenFeeDataTask as Promise<void> & { taskName?: string; priority?: number }
          ).taskName = `TokenFeeData-${chain}`
          ;(
            tokenFeeDataTask as Promise<void> & { taskName?: string; priority?: number }
          ).priority = 3
          warmupPromises.push(tokenFeeDataTask)
        }
        const tokenMarketTask = warmupTokenMarketCache(chain, tokenLimit)
        ;(
          tokenMarketTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TokenMarket-${chain}`
        ;(tokenMarketTask as Promise<void> & { taskName?: string; priority?: number }).priority = 3
        warmupPromises.push(tokenMarketTask)
        const tokenChartLimit = Math.min(20, tokenLimit)
        const tokenChartTask = warmupTokenChartCache(chain, tokenChartLimit)
        ;(
          tokenChartTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TokenChart-${chain}`
        ;(tokenChartTask as Promise<void> & { taskName?: string; priority?: number }).priority = 3
        warmupPromises.push(tokenChartTask)
        const tokenProtectionTask = warmupTokenProtectionInfoCache(chain, tokenLimit)
        ;(
          tokenProtectionTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TokenProtectionInfo-${chain}`
        ;(
          tokenProtectionTask as Promise<void> & { taskName?: string; priority?: number }
        ).priority = 3
        warmupPromises.push(tokenProtectionTask)

        const metaTask = warmupMetaCache(chain, tokenLimit, poolLimit)
        ;(
          metaTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `Meta-${chain}`
        ;(metaTask as Promise<void> & { taskName?: string; priority?: number }).priority = 3
        warmupPromises.push(metaTask)
      }

      // ✅ 优先级4: Transaction 数据（minimal 默认不预热）
      const shouldWarmupTransactions = getEnvBoolean(
        'WARMUP_TRANSACTIONS_ENABLED',
        !isMinimalWarmup,
      )
      if (shouldWarmupTransactions) {
        // Token 字段级：Token.v2Transactions / Token.v3Transactions / Token.v4Transactions
        const tokenTxTask = warmupTokenTransactionsCache(chain, Math.min(20, tokenLimit))
        ;(
          tokenTxTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TokenTransactions-${chain}`
        ;(tokenTxTask as Promise<void> & { taskName?: string; priority?: number }).priority = 4
        warmupPromises.push(tokenTxTask)

        // V3 Transactions (中频)
        const txV3Task = warmupTransactionsCache(chain, ProtocolVersion.V3, transactionLimit)
        ;(
          txV3Task as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TxV3-${chain}`
        ;(txV3Task as Promise<void> & { taskName?: string; priority?: number }).priority = 4
        warmupPromises.push(txV3Task)

        // V4 Transactions (中频)
        const txV4Task = warmupTransactionsCache(chain, ProtocolVersion.V4, transactionLimit)
        ;(
          txV4Task as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TxV4-${chain}`
        ;(txV4Task as Promise<void> & { taskName?: string; priority?: number }).priority = 4
        warmupPromises.push(txV4Task)

        // V2 Transactions (低频，可选)
        const txV2Task = warmupTransactionsCache(chain, ProtocolVersion.V2, transactionLimit)
        ;(
          txV2Task as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TxV2-${chain}`
        ;(txV2Task as Promise<void> & { taskName?: string; priority?: number }).priority = 5
        warmupPromises.push(txV2Task)
      }

      if (!isMinimalWarmup) {
        const topTokensTask = warmupTopTokensCache(chain, 1, tokenLimit)
        ;(
          topTokensTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `TopTokens-${chain}`
        ;(topTokensTask as Promise<void> & { taskName?: string; priority?: number }).priority = 5
        warmupPromises.push(topTokensTask)

        const isStaleTask = warmupIsV3SubgraphStaleCache(chain)
        ;(
          isStaleTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `IsV3SubgraphStale-${chain}`
        ;(isStaleTask as Promise<void> & { taskName?: string; priority?: number }).priority = 5
        warmupPromises.push(isStaleTask)

        const histVolCombos: [ProtocolVersion, HistoryDuration][] = [
          [ProtocolVersion.V2, HistoryDuration.Month],
          [ProtocolVersion.V3, HistoryDuration.Month],
          [ProtocolVersion.V4, HistoryDuration.Month],
          [ProtocolVersion.V3, HistoryDuration.Day],
        ]
        for (const [ver, dur] of histVolCombos) {
          const histVolTask = warmupHistoricalProtocolVolumeCache(chain, ver, dur)
          ;(
            histVolTask as Promise<void> & { taskName?: string; priority?: number }
          ).taskName = `HistoricalProtocolVolume-${chain}-${ver}-${dur}`
          ;(histVolTask as Promise<void> & { taskName?: string; priority?: number }).priority = 5
          warmupPromises.push(histVolTask)
        }

        const dailyTvlTask = warmupDailyProtocolTvlCache(chain)
        ;(
          dailyTvlTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `DailyProtocolTvl-${chain}`
        ;(dailyTvlTask as Promise<void> & { taskName?: string; priority?: number }).priority = 5
        warmupPromises.push(dailyTvlTask)

        const v3PairTask = warmupV3PoolsForTokenPairCache(chain, 5)
        ;(
          v3PairTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `V3PoolsForTokenPair-${chain}`
        ;(v3PairTask as Promise<void> & { taskName?: string; priority?: number }).priority = 5
        warmupPromises.push(v3PairTask)

        const v4PairTask = warmupV4PoolsForTokenPairCache(chain, 5)
        ;(
          v4PairTask as Promise<void> & { taskName?: string; priority?: number }
        ).taskName = `V4PoolsForTokenPair-${chain}`
        ;(v4PairTask as Promise<void> & { taskName?: string; priority?: number }).priority = 5
        warmupPromises.push(v4PairTask)
      }

      const stubTask = warmupQueryFieldStubCaches(chain)
      ;(
        stubTask as Promise<void> & { taskName?: string; priority?: number }
      ).taskName = `QueryFieldStub-${chain}`
      ;(stubTask as Promise<void> & { taskName?: string; priority?: number }).priority = 6
      warmupPromises.push(stubTask)
    }

    // ✅ 按优先级执行预热任务（高优先级先执行，提升关键数据可用性）
    // 注意：虽然使用 Promise.allSettled 并行执行，但通过优先级分组可以优化执行顺序
    const results = await Promise.allSettled(warmupPromises)

    // Collect results with priority information
    results.forEach((result, index) => {
      const task = warmupPromises[index] as Promise<void> & { taskName?: string; priority?: number }
      const taskName = task.taskName || `Task-${index}`
      const priority = task.priority || 999

      if (result.status === 'fulfilled') {
        taskResults.push({ task: `${taskName} (P${priority})`, status: 'fulfilled' })
      } else {
        taskResults.push({
          task: `${taskName} (P${priority})`,
          status: 'rejected',
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        })
      }
    })

    const duration = getCurrentTimestamp() - startTime
    const successCount = taskResults.filter((r) => r.status === 'fulfilled').length
    const failureCount = taskResults.filter((r) => r.status === 'rejected').length

    // ✅ 优化后的日志输出，包含更多有用信息
    getLogger().info('CacheWarmup: Completed optimized startup cache warmup', {
      duration: `${duration}ms`,
      durationSeconds: `${(duration / 1000).toFixed(2)}s`,
      totalTasks: taskResults.length,
      successCount,
      failureCount,
      successRate:
        taskResults.length > 0
          ? `${((successCount / taskResults.length) * 100).toFixed(1)}%`
          : 'n/a',
      chains: mainnetChains.length,
      poolLimit,
      tokenLimit,
      transactionLimit,
      source: 'local',
      note: 'Optimized based on frontend usage patterns - high priority queries first',
    })

    // Log failed tasks if any (grouped by priority for easier debugging)
    if (failureCount > 0) {
      const failedTasks = taskResults.filter((r) => r.status === 'rejected')
      const failedByPriority = failedTasks.reduce((acc, task) => {
        const priority = task.task.match(/P(\d+)/)?.[1] || 'unknown'
        if (!acc[priority]) {
          acc[priority] = []
        }
        acc[priority].push({ task: task.task.replace(/\s*\(P\d+\)/, ''), error: task.error })
        return acc
      }, {} as Record<string, Array<{ task: string; error?: string }>>)

      getLogger().warn('CacheWarmup: Some warmup tasks failed', {
        failedTasks: failedByPriority,
        totalFailed: failureCount,
        note: 'This is non-critical. System will continue to work normally. High priority tasks should be investigated.',
      })
    }

    // ✅ 启动 currency:ETH 定时刷新，避免 TTL 5 分钟后过期导致 Cache MISS (expired)（可由 startupOptions.skipPeriodicBundleWarmup 关闭）
    if (!startupOptions?.skipPeriodicBundleWarmup) {
      startPeriodicBundleWarmup()
    }

    // ✅ 性能优化说明
    // Note: Redis cache verification removed to prevent potential stack overflow
    // Redis caching is working correctly as evidenced by the warmup logs showing
    // successful cache operations. Manual verification can be done via Redis CLI if needed.
    //
    // 🎯 优化说明：
    // 1. 根据前端实际使用频率调整预热优先级（Token/TokenProject > Pools > Transactions）
    // 2. 减少启动时预热数量（poolLimit=10, transactionLimit=15），提升启动速度
    // 3. WARMUP_PROFILE=minimal|standard；WARMUP_TRANSACTIONS_ENABLED、WARMUP_FEE_DATA_ENABLED、WARMUP_CONNECT_GET_POOL_ENABLED、WARMUP_DNS_ENABLED
    // 4. tokenLimit 等见 DEFAULT_WARMUP_CONFIG / WARMUP_MAX_TOKENS
  } catch (error) {
    // ✅ 捕获所有初始化错误，确保即使预热失败也不会影响服务器启动
    getLogger().error('CacheWarmup: Critical error during warmup initialization', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      errorName: error instanceof Error ? error.name : typeof error,
      note: 'This is non-critical. Server will continue to work normally. Cache will be populated on-demand.',
    })
    // 不重新抛出错误，允许服务器继续启动
  } finally {
    // 仅限制启动预热阶段，结束后恢复 Redis 写入尝试
    process.env.REDIS_WARMUP_GATE_CLOSED = 'false'
  }
}
