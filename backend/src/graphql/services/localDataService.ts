/**
 * Local Data Service
 *
 * Reads data from backend/src/web JSON files as a data source for GraphQL resolvers.
 * This serves as an alternative or fallback to subgraph queries.
 * 与线上一致：将 apps/web/public/web 镜像合并进本目录请运行 `yarn sync:public-web-to-backend-web`（覆盖同名文件，不删除后端独有 JSON）。
 *
 * ✅ 与后端系统完全实现匹配：
 * - 数据源优先级：unifiedDataSource.json → localTokens.json / localPools.json → stablecoins.json → tokenlist.json（路径可由 TOKENLIST_JSON_PATH 覆盖，与 chainifiedTokenList 一致）；
 *   另：`src/web/tokens.coingecko.com/.../all.json`、`gateway.ipfs.io/ipns/tokens.uniswap.org/default.json`、`raw.githubusercontent.com/.../ba-sec-list.json`
 *   是前端 `LOCAL_WEB_TOKEN_LIST_PATHS`（apps/web）用的静态「/web/…」镜像，本模块不直接读。一份数据喂前后端：先 `yarn sync:public-web-to-backend-web`（或自行更新上述镜像），再于 backend 执行 `yarn build:tokenlist`（合并镜像 + workspace 默认列表 → chainify → `tokenlist.json`）；运行时只读 `tokenlist.json`，不扫三路径。
 *   getLocalTokens 合并上述 token 源并过滤无效链/地址；getLocalPools 合并 unifiedDataSource.pools 与 localPools.json（unified 优先，同池去重），避免仅有 unified 时丢掉文件中的直连池。
 *   不再合并 pools-*.json（已弃用）；各链池子请由 generateLocalPoolsData 写入 localPools.json / unifiedDataSource。
 * - 原生/空地址：getLocalToken、getLocalHistoricalPrice 仅按实际请求参数查（null/空 → ''），不做 getNativeAddress 等约定转换；数据源由调用方按实际请求修正。
 * - 调用方：quoteService.blockchain（getCurrentBlockNumber）、quoteService.multihop（getLocalPoolsForTokenPair）、poolService（getPoolsFromLocalData）、
 *   ConnectRPC getPoolService / getPairService（getLocalPool；getPool 未命中时可再走 getPoolService.subgraph）、listPoolsService（getLocalPoolsByChainId / getLocalPoolsForTokenPair）、
 *   GraphQL resolvers（token、pools、transactions 等）均从本模块读取本地数据。
 *
 * ✅ 「全部网络」（ALL_NETWORKS）精准实现：
 * - getLocalPoolsByChainId(chainId)、getLocalTokensByChainId(chainId) 接受 chainId 为 **number | string**；
 *   当 chainId === ALL_NETWORKS_ARG（'ALL_NETWORKS'）时返回全量数据，否则按单链过滤。
 * - 三条路径统一传 chainId（含 'ALL_NETWORKS'）给本模块，由本模块识别并返回对应数据：
 *   (1) exploreStatsService：getLocalPoolsByChainId(chainId)、getLocalTokensByChainId(chainId)。
 *   (2) protocolStatsService：getLocalPoolsByChainId(chainIdNorm)；aggregateProtocolStats 仅做数值聚合，不再按 chainId 过滤。
 *   (3) tokenRankingsService：getLocalTokensByChainId(chainId)。
 *
 * ## Token 列表 = 元数据为主（不要当行情源）
 * 以下数据源条目通常只有 **chainId / address / name / symbol / decimals / logoURI** 等（与 CoinGecko `tokens.coingecko.com/.../all.json` 同类），
 * **没有** 可用的价格曲线、OHLC、分桶成交量序列；行情应走 `tokenMarketService` + `historicalPrice.json` / `historicalVolume.json` 等，或显式允许的 CoinGecko `market_chart` / 汇率 API。
 * - **宜只当元数据用的合并结果**：`getLocalTokens` / `getTokensFromTokenList` / `tokenlist.json` / default-token-list。
 * - **主要消费「列表/元数据」的后端服务**（不应单靠列表推图表）：`tokenProjectService`、`tokenProjectBatchService`、`tokenProjectsService`、`tokenDisplayResolver`、`tokensService`（getLocalTokenForLookup）、
 *   `tradingApi` 的 `swappableTokensService`（chainifiedTokenList）、`chainInfoService`（桥接常量 + `getLocalTokens` 仅用于链存在性/链 ID 枚举）、`protectionInfoService`（符号/名称等；TVL/成交量多来自传入/链上/fee，非 tokenlist）。
 * - **行情与历史序列**：`tokenMarketService`；`exploreStatsService` 等若从 `localTokens.market` 读价量，依赖的是 **enrich 脚本写入** 的字段，不是 tokenlist 文件本身。
 */

import fs from 'fs'
import path from 'path'
import { buildPoolIdToAddressMapForChain } from '../../config/buildPoolIdToAddressMap.js'
import { Chain, Chain as ChainEnum } from '../../types/chain.js'
import { GraphQLTypename } from '../../types/graphql.js'
import { diagnoseJsonParseFailure, parseSafe } from '../../types/scalars.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId, isValidChainId } from '../client.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import {
  AddressValidator,
  filterTokensWithValidChainAddress,
  normalizeChain,
  resolveGraphqlChainFromTokenFields,
  SUPPORTED_CHAINS_FOR_LOCAL_DATA,
} from '../utils/validation.js'
// ✅ 使用 chainAddresses 作为 chainId ↔ Chain 的唯一数据源（与 quote、validation 等一致）
import type { Maybe } from '../../constants/chainAddresses.js'
import {
  BACKEND_KNOWN_CHAIN_IDS,
  getChainFromChainId,
  getErc20SymbolByChainAndAddress,
  getNativeAndWrappedAddressesForPoolMatching,
  getWrappedNativeAddressByChain,
  NATIVE_ADDRESS_FOR_TRADING_API,
  VALID_CHAINS,
} from '../../constants/chainAddresses.js'
import { isAllNetworksRequest } from '../../constants/enabledChains.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync, TTL_PRESETS } from '../utils/CacheTTL.js'
import { isInMemoryCacheValid, TTL_60_SEC_MS } from '../utils/LocalinMemoryCache.js'
// Import unified data source types from dataSource.types.ts
// This ensures consistency with frontend requests and GraphQL schema
import type { PoolData, TokenData } from '../../routes/functions/types.js'
import { clearListCache, getDefaultListTokensAsLocal } from '../../services/listsStore.js'
import { normalizeLocalPoolsV3V4TicksInPlace } from '../../services/quoteService.calculations.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import type {
  FeeData,
  HistoricalPoolPriceDataPointStructure,
  HistoricalPriceDataPointStructure,
  HistoricalProtocolStatsDataPointStructure,
  HistoricalTVLDataPointStructure,
  HistoricalVolumeDataPointStructure,
  LocalFeeDataSource,
  LocalPoolDataSource,
  LocalPortfolioDataSource,
  LocalTokenDataSource,
  LocalTransactionDataSource,
  NFTAssetDataSourceStructure,
  NFTCollectionDataSourceStructure,
  ProtectionInfo,
  TokenListDataSource,
  TokenMarket,
  UnifiedDataSourceMetadata,
  UnifiedDataSourceStructure,
  VersionInfo,
} from '../../types/dataSource.types.js'
import type { ProtocolVersion } from '../../types/graphql.js'
import { getBackendWebDir } from '../../utils/runtimePaths.js'
import { resolveOptionalTokenListJsonPathFromEnv } from '../../utils/tokenListCommitPath.js'
import { resolveLogoUrlFromJson } from '../../utils/tokenLogoResolver.js'
import { urlToLocalPath } from '../../utils/urlPathUtils.js'
import type {
  DataSourceRoot,
  PoolDataSourceGenerated,
  PortfolioDataSourceGenerated,
  RestDataSourceGenerated,
  TokenDataSourceGenerated,
} from '../../web/dataSourceInterfaces.generated.js'
import { toGraphQLMaybeString, toGraphQLTokenParentAddress } from '../utils/graphqlMaybe.js'
import {
  dedupeLocalTransactionsByHash,
  normalizeLocalTransactionProtocolVersion,
} from '../utils/normalizeLocalTransactionProtocolVersion.js'
import { getE2eTokenFeeFixture } from './e2eTokenFeeFixtures.js'

// File paths
const WEB_DATA_DIR = getBackendWebDir()

/** tokenlist.json：与 chainifiedTokenList / listsStore 同源；TOKENLIST_JSON_PATH 覆盖 web 默认路径 */
function getResolvedTokenListPathForMerge(): string {
  return resolveOptionalTokenListJsonPathFromEnv() ?? path.join(WEB_DATA_DIR, 'tokenlist.json')
}
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')
const UNIFIED_DATA_SOURCE_PATH = path.join(WEB_DATA_DIR, 'unifiedDataSource.json')

/** Resolved path for unifiedDataSource.json (with fallbacks for different run contexts). Cached after first resolve. */
let resolvedUnifiedDataSourcePath: string | null = null

/**
 * Get the path to unifiedDataSource.json. Tries primary path (relative to this file), then cwd-based fallbacks,
 * so that local data is found whether the backend runs from backend/ or monorepo root.
 */
function getResolvedUnifiedDataSourcePath(): string {
  if (resolvedUnifiedDataSourcePath !== null) {
    return resolvedUnifiedDataSourcePath
  }
  if (fs.existsSync(UNIFIED_DATA_SOURCE_PATH)) {
    resolvedUnifiedDataSourcePath = UNIFIED_DATA_SOURCE_PATH
    return resolvedUnifiedDataSourcePath
  }
  const cwd = process.cwd()
  const alternatives = [
    path.join(cwd, 'src', 'web', 'unifiedDataSource.json'),
    path.join(cwd, 'backend', 'src', 'web', 'unifiedDataSource.json'),
  ]
  for (const p of alternatives) {
    if (fs.existsSync(p)) {
      resolvedUnifiedDataSourcePath = p
      return resolvedUnifiedDataSourcePath
    }
  }
  resolvedUnifiedDataSourcePath = UNIFIED_DATA_SOURCE_PATH
  return resolvedUnifiedDataSourcePath
}
const LOCAL_TOKENS_PATH = path.join(WEB_DATA_DIR, 'localTokens.json')
const LOCAL_POOLS_PATH = path.join(WEB_DATA_DIR, 'localPools.json')
/** 已打过「按 chainId 过滤后剩余池数量」或「No pools found」的 chainId，同一进程内每个 chainId 只打一次 */
const loggedGetLocalPoolsByChainIdChainIds = new Set<number>()
const LOCAL_TRANSACTIONS_PATH = path.join(WEB_DATA_DIR, 'localTransactions.json')
const LOCAL_FEEDATA_PATH = path.join(WEB_DATA_DIR, 'localFeeData.json')
const LOCAL_NFTS_PATH = path.join(WEB_DATA_DIR, 'localNfts.json')
const STABLECOINS_PATH = path.join(WEB_DATA_DIR, 'stablecoins.json')
const HISTORICAL_TVL_PATH = path.join(WEB_DATA_DIR, 'historicalTVL.json')
const HISTORICAL_PRICE_PATH = path.join(WEB_DATA_DIR, 'historicalPrice.json')
const HISTORICAL_VOLUME_PATH = path.join(WEB_DATA_DIR, 'historicalVolume.json')
const HISTORICAL_POOL_VOLUME_PATH = path.join(WEB_DATA_DIR, 'historicalPoolVolume.json')
const HISTORICAL_POOL_PRICE_PATH = path.join(WEB_DATA_DIR, 'historicalPoolPrice.json')
const HISTORICAL_PROTOCOL_STATS_PATH = path.join(WEB_DATA_DIR, 'historicalProtocolStats.json')
const UNIFIED_DATA_SOURCE_METADATA_PATH = path.join(WEB_DATA_DIR, 'unifiedDataSourceMetadata.json')
const VERSION_INFO_PATH = path.join(WEB_DATA_DIR, 'versionInfo.json')
// Cache configuration (TTL for readJsonFile is resolved inside via getTTLByKeySync(CacheKeys.token(...)))

interface CacheEntry<T> {
  data: T
  timestamp: number
  sourceMtimeMs?: number
}

const LOCAL_DATA_MEMORY_CACHE_ENABLED =
  (process.env.LOCAL_DATA_MEMORY_CACHE_ENABLED || 'true').toLowerCase() !== 'false' &&
  (process.env.LOCAL_DATA_MEMORY_CACHE_ENABLED || 'true').toLowerCase() !== '0'

/** Corrupt-on-disk files: skip re-parse until mtime changes (prevents WARN spam). */
type JsonParseFailureCacheEntry = { sourceMtimeMs: number }
const jsonParseFailureByPath = new Map<string, JsonParseFailureCacheEntry>()

/** Test-only: clear parse-failure negative cache. */
export function resetLocalDataJsonParseFailureCacheForTests(): void {
  jsonParseFailureByPath.clear()
}

function shouldSampleDebug(rate: number = 0.02): boolean {
  return Math.random() < rate
}

/**
 * Unified data source types are now imported from dataSource.types.ts
 * This ensures consistency across the codebase（以 TypeScript 类型为准，不再维护独立 JSON Schema 文件）
 *
 * Imported types:
 * - VersionInfo
 * - UnifiedDataSourceMetadata
 * - UnifiedDataSourceStructure
 */

// Caches with proper types from dataSource.types.ts
let unifiedDataSourceCache: CacheEntry<UnifiedDataSourceStructure> | null = null
let tokensCache: CacheEntry<LocalTokenDataSource[]> | null = null
let tokenlistCache: CacheEntry<TokenListDataSource | { tokens?: LocalTokenDataSource[] }> | null =
  null
let stablecoinsCache: CacheEntry<LocalTokenDataSource[]> | null = null
let poolsCache: CacheEntry<LocalPoolDataSource[]> | null = null
let transactionsCache: CacheEntry<LocalTransactionDataSource[]> | null = null
let feeDataCache: CacheEntry<LocalFeeDataSource[]> | null = null
let nftsCache: CacheEntry<
  { data: NFTAssetDataSourceStructure[] } | NFTAssetDataSourceStructure[]
> | null = null
// Historical data caches use nested Record structures matching the JSON file format
// Format: { "chainId": { "tokenAddress": [HistoricalTVLDataPoint[]] } }
let historicalTVLCache: CacheEntry<
  Record<string, Record<string, Array<HistoricalTVLDataPointStructure>>>
> | null = null
// Format: { "chainId": { "tokenAddress": [HistoricalPriceDataPoint[]] } }
let historicalPriceCache: CacheEntry<
  Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>>
> | null = null
// Format: { "chainId": { "tokenAddress": [HistoricalVolumeDataPoint[]] } }
let historicalVolumeCache: CacheEntry<
  Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>
> | null = null
// Format: { "chainId": { "poolAddress": [HistoricalVolumeDataPoint[]] } }
let historicalPoolVolumeCache: CacheEntry<
  Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>
> | null = null
let historicalPoolPriceCache: CacheEntry<
  Record<string, Record<string, Array<HistoricalPoolPriceDataPointStructure>>>
> | null = null
// Format: { "chainId": [Array<HistoricalProtocolStatsDataPoint>] } (单层数组，不是嵌套数组)
let historicalProtocolStatsCache: CacheEntry<
  Record<string, Array<HistoricalProtocolStatsDataPointStructure>>
> | null = null

let unifiedDataSourceMetadataCache: CacheEntry<UnifiedDataSourceMetadata> | null = null

/** Per-source counters while merging token lists in getLocalTokens (avoid per-token log spam). */
type LocalTokenChainMergeSourceStats = {
  alignedFromChainId: number
  unknownChainId: number
  canonicalizedFromChain: number
  unknownChainIdCounts: Map<number, number>
}

type LocalTokenChainMergeStats = {
  bySource: Map<string, LocalTokenChainMergeSourceStats>
}

function ensureMergeSourceRow(
  stats: LocalTokenChainMergeStats,
  sourceName: string,
): LocalTokenChainMergeSourceStats {
  let row = stats.bySource.get(sourceName)
  if (!row) {
    row = {
      alignedFromChainId: 0,
      unknownChainId: 0,
      canonicalizedFromChain: 0,
      unknownChainIdCounts: new Map(),
    }
    stats.bySource.set(sourceName, row)
  }
  return row
}

function bumpChainIdCount(m: Map<number, number>, chainId: number): void {
  m.set(chainId, (m.get(chainId) ?? 0) + 1)
}

/** One line + structured meta after all normalizeTokenForMerge passes. */
function logLocalTokenChainMergeSummary(stats: LocalTokenChainMergeStats): void {
  let totalAligned = 0
  let totalUnknown = 0
  let totalCanon = 0
  const unknownGlobal = new Map<number, number>()
  for (const s of stats.bySource.values()) {
    totalAligned += s.alignedFromChainId
    totalUnknown += s.unknownChainId
    totalCanon += s.canonicalizedFromChain
    for (const [id, c] of s.unknownChainIdCounts) {
      unknownGlobal.set(id, (unknownGlobal.get(id) ?? 0) + c)
    }
  }
  if (totalAligned === 0 && totalUnknown === 0 && totalCanon === 0) {
    return
  }

  const bySource = Object.fromEntries(
    [...stats.bySource.entries()].map(([name, s]) => [
      name,
      {
        alignedFromChainId: s.alignedFromChainId,
        unknownChainId: s.unknownChainId,
        canonicalizedFromChain: s.canonicalizedFromChain,
      },
    ]),
  )

  const topUnknownChainIds = [...unknownGlobal.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([chainId, count]) => ({ chainId, count }))

  const msg =
    `localDataService.getLocalTokens: token chain normalization summary — ` +
    `alignedFromChainId=${totalAligned}, unknownChainId=${totalUnknown}, canonicalizedFromChain=${totalCanon}` +
    (topUnknownChainIds.length > 0
      ? ` (topUnknown=${topUnknownChainIds.map((r) => `${r.chainId}×${r.count}`).join(',')})`
      : '')

  const meta: Record<string, unknown> = {
    alignedFromChainIdTotal: totalAligned,
    unknownChainIdTotal: totalUnknown,
    canonicalizedFromChainTotal: totalCanon,
    bySource,
  }
  if (topUnknownChainIds.length > 0) {
    meta.topUnknownChainIds = topUnknownChainIds
  }

  if (totalUnknown > 0) {
    const trulyUnknown = topUnknownChainIds.filter(
      (row) => !BACKEND_KNOWN_CHAIN_IDS.includes(row.chainId),
    )
    if (trulyUnknown.length > 0) {
      meta.trulyUnknownChainIds = trulyUnknown
    }
    getLogger().warn(msg, meta)
  } else {
    getLogger().info(msg, meta)
  }
}

/**
 * 正整数 chainId（与 unifiedDataSourceChainAlignment、前端 UniverseChainId 一致）。
 */
function parsePositiveIntegerChainId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw === Math.trunc(raw) && raw > 0) {
    return raw
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim())
    if (Number.isFinite(n) && n === Math.trunc(n) && n > 0) {
      return n
    }
  }
  return null
}

let versionInfoCache: CacheEntry<VersionInfo> | null = null

/** Cache for getLocalTransactionsByChainAndVersion(chain, version). TTL 与 LocalinMemoryCache.TTL_60_SEC_MS 统一 */
const transactionsByChainVersionCache = new Map<string, CacheEntry<LocalTransactionDataSource[]>>()

/** Cache for getLocalTransactions() merged result. TTL 与 LocalinMemoryCache 统一（60s） */
let localTransactionsMergedCache: CacheEntry<LocalTransactionDataSource[]> | null = null

/** Cache for getLocalTransactionsByChain(chain) to avoid re-filtering 18k+ items per version (V2/V3/V4). TTL 60s. */
const transactionsByChainCache = new Map<string, CacheEntry<LocalTransactionDataSource[]>>()

/** chainId -> pools index, built from getLocalPools() result to avoid repeated full scans. */
let poolsByChainIdIndex: Map<number, LocalPoolDataSource[]> | null = null

/**
 * Merged + tick-normalized pool array returned by {@link getLocalPools}.
 * Without this, every ListPositions/ListPools call re-ran TickMath across the full universe
 * and blocked the Node event loop (Playwright /health became unreachable after Create).
 */
let normalizedLocalPoolsCache: {
  pools: LocalPoolDataSource[]
  unifiedMtimeMs: number | undefined
  localPoolsMtimeMs: number | undefined
} | null = null
/** chainId -> (sorted token-pair key) -> pools index for fast token-pair lookup. */
let poolsByTokenPairIndex: Map<number, Map<string, LocalPoolDataSource[]>> | null = null
type PoolProtocolBucket = 'V2' | 'V3' | 'V4' | 'UNKNOWN'
/** chainId -> pairKey -> protocolBucket -> pools index for direct version lookup. */
let poolsByTokenPairAndVersionIndex: Map<
  number,
  Map<string, Map<PoolProtocolBucket, LocalPoolDataSource[]>>
> | null = null
/** chainId -> pool lookup key -> pool (best-effort; first wins). */
let poolByLookupKeyIndex: Map<number, Map<string, LocalPoolDataSource>> | null = null
/** chainId -> protocolBucket -> pool lookup key -> pool (best-effort; first wins). */
let poolByLookupKeyAndVersionIndex: Map<
  number,
  Map<PoolProtocolBucket, Map<string, LocalPoolDataSource>>
> | null = null
/** chainId -> poolId(66) -> address(42) mapping cache, invalidated by unifiedDataSource mtime. */
const poolIdToAddressMapCacheByChainId = new Map<number, CacheEntry<Record<string, string>>>()

function buildTokenPairKey(a: string, b: string): string {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  return x <= y ? `${x}|${y}` : `${y}|${x}`
}

function getPoolProtocolBucket(pool: LocalPoolDataSource): PoolProtocolBucket {
  const pv = (pool.protocolVersion ?? '').toUpperCase()
  if (pv === 'V2' || pv === 'V3' || pv === 'V4') {
    return pv
  }
  return 'UNKNOWN'
}

function addPoolLookupKey(
  chainId: number,
  map: Map<number, Map<string, LocalPoolDataSource>>,
  key: string | null | undefined,
  pool: LocalPoolDataSource,
): void {
  if (!key || typeof key !== 'string') {
    return
  }
  const k = key.trim().toLowerCase()
  if (!k) {
    return
  }
  if (!map.has(chainId)) {
    map.set(chainId, new Map<string, LocalPoolDataSource>())
  }
  const byChain = map.get(chainId)!
  if (!byChain.has(k)) {
    byChain.set(k, pool)
  }
}

function addPoolLookupKeyByVersion(
  chainId: number,
  version: PoolProtocolBucket,
  map: Map<number, Map<PoolProtocolBucket, Map<string, LocalPoolDataSource>>>,
  key: string | null | undefined,
  pool: LocalPoolDataSource,
): void {
  if (!key || typeof key !== 'string') {
    return
  }
  const k = key.trim().toLowerCase()
  if (!k) {
    return
  }
  if (!map.has(chainId)) {
    map.set(chainId, new Map<PoolProtocolBucket, Map<string, LocalPoolDataSource>>())
  }
  const byChain = map.get(chainId)!
  if (!byChain.has(version)) {
    byChain.set(version, new Map<string, LocalPoolDataSource>())
  }
  const byVersion = byChain.get(version)!
  if (!byVersion.has(k)) {
    byVersion.set(k, pool)
  }
}

function rebuildPoolsByChainIdIndex(pools: LocalPoolDataSource[]): void {
  const index = new Map<number, LocalPoolDataSource[]>()
  const pairIndex = new Map<number, Map<string, LocalPoolDataSource[]>>()
  const pairVersionIndex = new Map<
    number,
    Map<string, Map<PoolProtocolBucket, LocalPoolDataSource[]>>
  >()
  const lookupIndex = new Map<number, Map<string, LocalPoolDataSource>>()
  const lookupVersionIndex = new Map<
    number,
    Map<PoolProtocolBucket, Map<string, LocalPoolDataSource>>
  >()
  for (const pool of pools) {
    let cid: number | null = null
    if (pool.chainId != null) {
      const parsed =
        typeof pool.chainId === 'number' ? pool.chainId : Number.parseInt(String(pool.chainId), 10)
      cid = Number.isFinite(parsed) ? parsed : null
    } else if (pool.chain != null) {
      cid = getChainIdNumber(pool.chain as Chain)
    }
    if (cid == null) {
      continue
    }
    if (!index.has(cid)) {
      index.set(cid, [])
    }
    index.get(cid)!.push(pool)

    // Pool lookup keys (fast path for getLocalPool / getPoolByVersion).
    const bucket = getPoolProtocolBucket(pool)
    const id = (typeof pool.id === 'string' ? pool.id : null) ?? null
    const address = (typeof pool.address === 'string' ? pool.address : null) ?? null
    const poolId = (typeof pool.poolId === 'string' ? pool.poolId : null) ?? null
    addPoolLookupKey(cid, lookupIndex, id, pool)
    addPoolLookupKey(cid, lookupIndex, address, pool)
    addPoolLookupKey(cid, lookupIndex, poolId, pool)
    // Also accept "chainId:address" lookup shape used by callers.
    if (address) {
      addPoolLookupKey(cid, lookupIndex, `${cid}:${address}`, pool)
    }
    addPoolLookupKeyByVersion(cid, bucket, lookupVersionIndex, id, pool)
    addPoolLookupKeyByVersion(cid, bucket, lookupVersionIndex, address, pool)
    addPoolLookupKeyByVersion(cid, bucket, lookupVersionIndex, poolId, pool)
    if (address) {
      addPoolLookupKeyByVersion(cid, bucket, lookupVersionIndex, `${cid}:${address}`, pool)
    }

    const token0 = getPoolTokenAddress(pool.token0)
    const token1 = getPoolTokenAddress(pool.token1)
    if (!token0 || !token1) {
      continue
    }
    if (!pairIndex.has(cid)) {
      pairIndex.set(cid, new Map<string, LocalPoolDataSource[]>())
    }
    const chainPairIndex = pairIndex.get(cid)!
    const key = buildTokenPairKey(token0, token1)
    if (!chainPairIndex.has(key)) {
      chainPairIndex.set(key, [])
    }
    chainPairIndex.get(key)!.push(pool)

    if (!pairVersionIndex.has(cid)) {
      pairVersionIndex.set(cid, new Map<string, Map<PoolProtocolBucket, LocalPoolDataSource[]>>())
    }
    const chainPairVersionIndex = pairVersionIndex.get(cid)!
    if (!chainPairVersionIndex.has(key)) {
      chainPairVersionIndex.set(key, new Map<PoolProtocolBucket, LocalPoolDataSource[]>())
    }
    const byVersion = chainPairVersionIndex.get(key)!
    if (!byVersion.has(bucket)) {
      byVersion.set(bucket, [])
    }
    byVersion.get(bucket)!.push(pool)
  }
  poolsByChainIdIndex = index
  poolsByTokenPairIndex = pairIndex
  poolsByTokenPairAndVersionIndex = pairVersionIndex
  poolByLookupKeyIndex = lookupIndex
  poolByLookupKeyAndVersionIndex = lookupVersionIndex
}

/**
 * Get unified data source metadata from unifiedDataSourceMetadata.json
 */
export function getUnifiedDataSourceMetadata(): UnifiedDataSourceMetadata | null {
  const entry = readJsonFile<UnifiedDataSourceMetadata>(
    UNIFIED_DATA_SOURCE_METADATA_PATH,
    unifiedDataSourceMetadataCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (entry) {
    unifiedDataSourceMetadataCache = entry
    return entry.data
  }
  return null
}

/**
 * Get version info from versionInfo.json
 */
export function getVersionInfo(): VersionInfo | null {
  const entry = readJsonFile<VersionInfo>(
    VERSION_INFO_PATH,
    versionInfoCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (entry) {
    versionInfoCache = entry
    return entry.data
  }
  return null
}
/**
 * Read and parse JSON file with caching.
 * Parse failures are negative-cached by mtime so corrupt large files (e.g. truncated
 * historicalPrice.json) do not re-parse and WARN on every GraphQL field resolve.
 */
function readJsonFile<T>(
  filePath: string,
  cache: CacheEntry<T> | null,
  chain: Chain,
  address: string,
): CacheEntry<T> | null {
  try {
    // Check if file exists
    if (!fs.existsSync(filePath)) {
      jsonParseFailureByPath.delete(filePath)
      getLogger().debug(`localDataService.readJsonFile: File not found: ${filePath}`)
      return null
    }

    const stats = fs.statSync(filePath)
    const mtimeMs = stats.mtimeMs

    const failure = jsonParseFailureByPath.get(filePath)
    if (failure && failure.sourceMtimeMs === mtimeMs) {
      getLogger().debug(
        `localDataService.readJsonFile: skip re-parse of known-bad file (mtime unchanged): ${filePath}`,
      )
      return null
    }

    // 统一内存缓存策略：TTL 为毫秒（getTTLByKeySync 返回 ms），与 getCurrentTimestamp 一致
    const ttlMs = getTTLByKeySync(CacheKeys.token({ chain, address: address || '' }))
    if (
      LOCAL_DATA_MEMORY_CACHE_ENABLED &&
      isInMemoryCacheValid(cache, ttlMs ?? 0) &&
      cache?.sourceMtimeMs === mtimeMs
    ) {
      return cache!
    }

    // Read and parse file (RFC 8259)
    const fileContent = fs.readFileSync(filePath, 'utf-8')
    const parsed = parseSafe(fileContent)
    if (parsed === null) {
      const reason = diagnoseJsonParseFailure(fileContent)
      jsonParseFailureByPath.set(filePath, { sourceMtimeMs: mtimeMs })
      getLogger().warn(
        `localDataService.readJsonFile: JSON parse failed, treat as unavailable data (${filePath}, bytes=${fileContent.length}, reason=${reason})`,
      )
      return null
    }
    jsonParseFailureByPath.delete(filePath)
    const data = parsed as T

    const entry: CacheEntry<T> = {
      data,
      timestamp: getCurrentTimestamp(),
      sourceMtimeMs: mtimeMs,
    }

    // Only log file loading in development mode with VERBOSE_LOGS to reduce noise
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.readJsonFile: Loaded ${filePath} (${
          Array.isArray(data) ? data.length : 'object'
        } items)`,
      )
    }

    return entry
  } catch (error) {
    getLogger().error(`localDataService.readJsonFile: Failed to read ${filePath}:`, {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Test helper: exercise {@link readJsonFile} against an arbitrary path (memory-cache bypassed
 * via unique chain/address keys when callers pass distinct addresses).
 */
export function readJsonFileForTests<T>(
  filePath: string,
  chain: Chain = ChainEnum.Ethereum,
  address = 'readJsonFileForTests',
): T | null {
  const entry = readJsonFile<T>(filePath, null, chain, address)
  return entry?.data ?? null
}

/**
 * Get all tokens from tokenlist.json (tokens array)
 * Returns only the tokens array, not the full TokenListDataSource structure
 */
/**
 * Type guard to check if data is TokenListDataSource structure
 */
export function isTokenListDataSource(
  data: unknown,
): data is TokenListDataSource | { tokens?: LocalTokenDataSource[] } {
  return typeof data === 'object' && data !== null && !Array.isArray(data) && 'tokens' in data
}

/**
 * Type guard to check if data is array of LocalTokenDataSource
 */
export function isLocalTokenDataSourceArray(data: unknown): data is LocalTokenDataSource[] {
  return Array.isArray(data) && data.length > 0 && typeof data[0] === 'object'
}

export function getTokensFromTokenList(context?: Record<string, unknown>): LocalTokenDataSource[] {
  const mergedContext = {
    ...(context ? { ...context } : {}),
  }
  const entry = readJsonFile(
    getResolvedTokenListPathForMerge(),
    tokenlistCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (!entry?.data) {
    return []
  }

  tokenlistCache = entry

  // tokenlist.json has structure: { tokens: [...] }
  if (isTokenListDataSource(entry.data)) {
    const tokenListData = entry.data
    if (tokenListData.tokens && isLocalTokenDataSourceArray(tokenListData.tokens)) {
      return tokenListData.tokens.map((token) => ({
        ...token,
        context,
      }))
    }
  }

  // If it's already an array (shouldn't happen, but handle it)
  if (isLocalTokenDataSourceArray(entry.data)) {
    return entry.data.map((token) => ({
      ...token,
      context: mergedContext,
    }))
  }

  return []
}

/**
 * Get unified data source (if available).
 * Uses resolved path so local data is found whether backend runs from backend/ or monorepo root.
 */
export function getUnifiedDataSource(): UnifiedDataSourceStructure | null {
  const filePath = getResolvedUnifiedDataSourcePath()
  const entry = readJsonFile<UnifiedDataSourceStructure>(
    filePath,
    unifiedDataSourceCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (entry) {
    unifiedDataSourceCache = entry
    return entry.data
  }
  return null
}

/**
 * Preload unified data at startup and return stats for logging.
 * Ensures the first quote/GraphQL request sees local data without cold read.
 *
 * 同时预热 getLocalTokens（含 unifiedDataSource、localTokens、stablecoins、tokenlist 的合并结果），
 * 使 warmup 阶段和首笔 token 请求无需冷读。
 */
export function preloadUnifiedDataForStartup(): {
  resolvedPath: string
  fileExists: boolean
  tokensCount: number
  poolsCount: number
  localTokensCount: number
} {
  const resolvedPath = getResolvedUnifiedDataSourcePath()
  const fileExists = fs.existsSync(resolvedPath)
  const data = getUnifiedDataSource()
  const localTokens = getLocalTokens()
  // Hot-path prewarm: frequently requested chains to reduce first-query latency.
  void getLocalPoolsByChainId(1)
  void getLocalPoolsByChainId(8453)
  void getLocalPoolsByChainId(42161)
  void import('../../services/quoteService.multihop.js').then(
    ({ warmupGraphPoolCache, DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS }) =>
      warmupGraphPoolCache(DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS),
  )
  return {
    resolvedPath,
    fileExists,
    tokensCount: data?.tokens?.length ?? 0,
    poolsCount: data?.pools?.length ?? 0,
    localTokensCount: localTokens.length,
  }
}

/**
 * Get all tokens from localTokens.json (direct array)
 */
export function getTokensFromLocalTokens(): LocalTokenDataSource[] {
  const entry = readJsonFile(
    LOCAL_TOKENS_PATH,
    tokensCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (entry) {
    tokensCache = entry
    return entry.data
  }
  return []
}

/**
 * Get all tokens from both tokenlist.json and localTokens.json
 * Priority: localTokens.json first, then tokenlist.json
 */
// Cache for getLocalTokens result to avoid repeated file reads and log spam
let cachedLocalTokens: { data: LocalTokenDataSource[]; timestamp: number } | null = null

/** projectId (lowercase) → tokens[] 索引，避免 TokenProject.tokens 全量 filter */
let projectIdToTokensIndex: Map<string, Array<{ chain: Chain; address: string }>> | null = null

/** chainId:address / CHAIN:address / token.id → token，避免 getLocalToken O(n) 全表扫描 */
let localTokenLookupIndex: Map<string, LocalTokenDataSource> | null = null

function tokenChainIdForIndex(token: LocalTokenDataSource): number | null {
  if (token.chainId != null) {
    const n =
      typeof token.chainId === 'number' ? token.chainId : Number.parseInt(String(token.chainId), 10)
    return Number.isFinite(n) && n > 0 ? n : null
  }
  const chain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
  if (chain != null) {
    try {
      return getChainId(chain)
    } catch {
      return null
    }
  }
  return null
}

function buildLocalTokenLookupIndex(
  tokens: LocalTokenDataSource[],
): Map<string, LocalTokenDataSource> {
  const index = new Map<string, LocalTokenDataSource>()
  for (const token of tokens) {
    const chainId = tokenChainIdForIndex(token)
    const chainUpper = token.chain != null ? String(token.chain).toUpperCase() : null
    const rawAddr = token.address
    const addrLower =
      rawAddr != null && typeof rawAddr === 'string' && rawAddr.trim() !== ''
        ? token.chain === ChainEnum.Solana
          ? rawAddr.trim()
          : rawAddr.toLowerCase()
        : null

    if (chainId != null && addrLower) {
      index.set(`${chainId}:${addrLower}`, token)
    }
    if (chainUpper && addrLower) {
      index.set(`${chainUpper}:${addrLower}`, token)
    }
    if (typeof token.id === 'string' && token.id.trim() !== '') {
      index.set(token.id.toLowerCase(), token)
    }
  }
  return index
}

function lookupLocalTokenFromIndex(
  effectiveChain: Chain,
  chainId: number,
  addressLower: string | null | undefined,
): LocalTokenDataSource | null {
  if (!localTokenLookupIndex || addressLower == null || addressLower === '') {
    return null
  }
  const chainUpper = String(effectiveChain).toUpperCase()
  return (
    localTokenLookupIndex.get(`${chainId}:${addressLower}`) ??
    localTokenLookupIndex.get(`${chainUpper}:${addressLower}`) ??
    null
  )
}

function buildProjectIdToTokensIndex(
  tokens: LocalTokenDataSource[],
): Map<string, Array<{ chain: Chain; address: string }>> {
  const index = new Map<string, Array<{ chain: Chain; address: string }>>()
  for (const token of tokens) {
    const projectId = (token.project as { id?: string } | undefined)?.id ?? token.id
    if (!projectId || typeof projectId !== 'string') {
      continue
    }
    const chain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
    if (!chain) {
      continue
    }
    const address =
      token.address ?? (typeof token.id === 'string' ? token.id.split(':')[1] : '') ?? ''
    if (!address) {
      continue
    }
    const key = projectId.toLowerCase().trim()
    if (!index.has(key)) {
      index.set(key, [])
    }
    index.get(key)!.push({ chain, address: address.toLowerCase() })
  }
  return index
}

/**
 * 按 projectId 查属于该 project 的 (chain, address) 列表，走索引，避免全量 getLocalTokens + filter。
 * 与 TokenProject.tokens 的 simple project ID 路径一致。
 */
export function getTokensByProjectId(projectId: string): Array<{ chain: Chain; address: string }> {
  if (!projectId || typeof projectId !== 'string' || projectId.trim() === '') {
    return []
  }
  getLocalTokens()
  if (!projectIdToTokensIndex) {
    return []
  }
  const key = projectId.toLowerCase().trim()
  return projectIdToTokensIndex.get(key) ?? []
}

/**
 * Clear the local tokens cache
 * Useful when tokens are added/updated and we want to force a reload
 */
export function clearLocalTokensCache(): void {
  cachedLocalTokens = null
  projectIdToTokensIndex = null
  localTokenLookupIndex = null
}

/**
 * Await-free startup warmup: merge local token JSON once before first SearchTokens / GraphQL token path.
 * Mirrors production pre-listen warmup; safe to call multiple times (cache hit after first merge).
 */
export function warmupLocalTokensCacheOnStartup(): { tokenCount: number; durationMs: number } {
  const startMs = getCurrentTimestamp()
  const tokens = getLocalTokens()
  const durationMs = getCurrentTimestamp() - startMs
  getLogger().info('localDataService: local tokens merge ready', {
    tokenCount: tokens.length,
    durationMs,
  })
  return { tokenCount: tokens.length, durationMs }
}

/**
 * Get all tokens from stablecoins.json (stable data source)
 * 与 getTokensFromLocalTokens、getTokensFromTokenList 保持一致的 readJsonFile + 缓存策略
 */
function getTokensFromStablecoins(): LocalTokenDataSource[] {
  const entry = readJsonFile<LocalTokenDataSource[]>(
    STABLECOINS_PATH,
    stablecoinsCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (!entry?.data) {
    return []
  }
  stablecoinsCache = entry
  return Array.isArray(entry.data) ? entry.data : []
}

export function getLocalTokens(context?: Record<string, unknown>): LocalTokenDataSource[] {
  // 统一内存缓存策略：至少 1h TTL，避免每次请求重读 4 个 JSON
  const tokenTTL = getTTLByKeySync(
    CacheKeys.token({ chain: ChainEnum.Ethereum, address: NATIVE_ADDRESS_FOR_TRADING_API }),
  )
  const localTokensCacheTTLMs = Math.max(tokenTTL ?? 0, TTL_PRESETS.LONG)
  if (cachedLocalTokens && isInMemoryCacheValid(cachedLocalTokens, localTokensCacheTTLMs)) {
    // ✅ 性能优化：只在有 context 时才 map，避免不必要的对象展开
    if (context && Object.keys(context).length > 0) {
      return cachedLocalTokens.data.map((token) => ({
        ...token,
        context,
      }))
    }
    return cachedLocalTokens.data
  }

  // ✅ 合并所有数据源，优先级从高到低：
  // Merge all data sources, priority from high to low:
  // 1. unifiedDataSource.json
  // 2. localTokens.json
  // 3. stablecoins.json (field-level override: symbol/name/decimals only)
  // 4. tokenlist.json (fallback)

  const allTokens: LocalTokenDataSource[] = []
  const tokenMap = new Map<string, LocalTokenDataSource>() // Use Map to deduplicate by chainId:address
  const mergeStats: LocalTokenChainMergeStats = { bySource: new Map() }

  const normalizeTokenForMerge = (
    token: LocalTokenDataSource,
    sourceName: string,
    stats: LocalTokenChainMergeStats,
  ): LocalTokenDataSource => {
    if (!token || typeof token !== 'object') {
      return token
    }

    // ① 与 unifiedDataSourceChainAlignment、前端 chainInfo 一致：只要 JSON 里存在**有效正整数 chainId**，就以它为真源，绝不用 `chain` 去覆盖该 chainId。
    //    - 可映射（CHAIN_ID_TO_CHAIN）：对齐 `chain` 为 GraphQL 枚举。
    //    - 不可映射（新链/未入库 ID）：保留 chainId，仅规范为 number；不因 `chain: ETHEREUM` 把 99999 改成 1。
    const parsedId = parsePositiveIntegerChainId(token.chainId)
    if (parsedId !== null) {
      const chainFromId = getChainFromChainId(parsedId)
      if (chainFromId !== null) {
        const rawLabel =
          token.chain != null && String(token.chain).trim() !== ''
            ? String(token.chain).trim().toUpperCase()
            : ''
        const declaredOk = rawLabel !== '' && VALID_CHAINS.includes(rawLabel as Chain)
        const needsAlign = !declaredOk || (rawLabel as Chain) !== chainFromId
        if (needsAlign) {
          const row = ensureMergeSourceRow(stats, sourceName)
          row.alignedFromChainId += 1
        }
        return {
          ...token,
          chain: chainFromId,
          chainId: parsedId,
        }
      }
      const row = ensureMergeSourceRow(stats, sourceName)
      row.unknownChainId += 1
      bumpChainIdCount(row.unknownChainIdCounts, parsedId)
      // GraphQL Chain! 须为合法枚举；未知 chainId 映射为 UNKNOWN_CHAIN（与 contractService SDK 别名一致）
      return {
        ...token,
        chain: ChainEnum.UnknownChain,
        chainId: parsedId,
      }
    }

    // ② 无有效数字 chainId（缺失/非整数/≤0）：才用 `chain` → canonical chainId（兼容仅写 chain 的 tokenlist）
    // Also recover chainId from id "10143:0x…" when chain is a legacy label (MONAD_TESTNET).
    if (!token.chain) {
      return token
    }
    try {
      let chainIdFromId: number | undefined
      if (typeof token.id === 'string' && token.id.includes(':')) {
        const parsed = Number.parseInt(token.id.split(':')[0] ?? '', 10)
        if (Number.isFinite(parsed) && parsed > 0) {
          chainIdFromId = parsed
        }
      }
      const resolved = resolveGraphqlChainFromTokenFields(
        token.chain,
        token.chainId ?? chainIdFromId,
      )
      if (!resolved) {
        return token
      }
      const canonicalChainId = getChainId(resolved)
      const parsedChainId = Number(token.chainId)
      if (!Number.isFinite(parsedChainId) || parsedChainId !== canonicalChainId) {
        const row = ensureMergeSourceRow(stats, sourceName)
        row.canonicalizedFromChain += 1
        return {
          ...token,
          chain: resolved,
          chainId: canonicalChainId,
        }
      }
      return {
        ...token,
        chain: resolved,
      }
    } catch {
      return token
    }
  }

  // 1. First load from unifiedDataSource.json
  const unifiedData = getUnifiedDataSource()
  if (unifiedData?.tokens && unifiedData.tokens.length > 0) {
    for (const rawToken of unifiedData.tokens) {
      const token = normalizeTokenForMerge(rawToken, 'unifiedDataSource.json', mergeStats)
      const key = `${token.chainId}:${token.address?.toLowerCase() || ''}`
      if (!tokenMap.has(key)) {
        tokenMap.set(key, token)
      }
    }
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalTokens: Loaded ${unifiedData.tokens.length} tokens from unifiedDataSource.json`,
      )
    }
  }

  // 2. Then load from localTokens.json
  const localTokens = getTokensFromLocalTokens()
  if (localTokens.length > 0) {
    for (const rawToken of localTokens) {
      const token = normalizeTokenForMerge(rawToken, 'localTokens.json', mergeStats)
      const key = `${token.chainId}:${token.address?.toLowerCase() || ''}`
      if (!tokenMap.has(key)) {
        tokenMap.set(key, token)
      }
    }
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalTokens: Loaded ${localTokens.length} tokens from localTokens.json`,
      )
    }
  }

  // 3. Apply stablecoins.json as field-level override (symbol/name/decimals only)
  const stablecoins = getTokensFromStablecoins()
  if (stablecoins.length > 0) {
    let overrideCount = 0
    let insertCount = 0
    for (const rawToken of stablecoins) {
      const token = normalizeTokenForMerge(rawToken, 'stablecoins.json', mergeStats)
      const key = `${token.chainId}:${token.address?.toLowerCase() || ''}`
      const existing = tokenMap.get(key)
      if (!existing) {
        tokenMap.set(key, token)
        insertCount++
        continue
      }

      let changed = false
      if (token.symbol && existing.symbol !== token.symbol) {
        existing.symbol = token.symbol
        changed = true
      }
      if (token.name && existing.name !== token.name) {
        existing.name = token.name
        changed = true
      }
      if (
        typeof token.decimals === 'number' &&
        Number.isFinite(token.decimals) &&
        existing.decimals !== token.decimals
      ) {
        existing.decimals = token.decimals
        changed = true
      }

      const stableAddr = String(token.address ?? '').toLowerCase()
      const syncFields = (target?: LocalTokenDataSource): void => {
        if (!target) {
          return
        }
        if (token.symbol && target.symbol !== token.symbol) {
          target.symbol = token.symbol
          changed = true
        }
        if (token.name && target.name !== token.name) {
          target.name = token.name
          changed = true
        }
        if (
          typeof token.decimals === 'number' &&
          Number.isFinite(token.decimals) &&
          target.decimals !== token.decimals
        ) {
          target.decimals = token.decimals
          changed = true
        }
      }

      // Also sync nested snapshots, but only symbol/name/decimals.
      const marketToken = existing.market?.token as LocalTokenDataSource | undefined
      const marketAddr = String(marketToken?.address ?? '').toLowerCase()
      if (marketToken && (!marketAddr || marketAddr === stableAddr)) {
        syncFields(marketToken)
      }
      const projectTokens = existing.project?.tokens as LocalTokenDataSource[] | undefined
      if (Array.isArray(projectTokens)) {
        for (const projectToken of projectTokens) {
          const projectAddr = String(projectToken?.address ?? '').toLowerCase()
          if (!projectAddr || projectAddr === stableAddr) {
            syncFields(projectToken)
          }
        }
      }

      if (changed) {
        tokenMap.set(key, existing)
        overrideCount++
      }
    }
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalTokens: Applied stablecoins field override symbol/name/decimals (overrides=${overrideCount}, inserts=${insertCount})`,
      )
    }
  }

  // 4. Fallback to tokenlist.json
  const tokenlistTokens = getTokensFromTokenList(context)
  if (tokenlistTokens.length > 0) {
    for (const rawToken of tokenlistTokens) {
      const token = normalizeTokenForMerge(rawToken, 'tokenlist.json', mergeStats)
      const key = `${token.chainId}:${token.address?.toLowerCase() || ''}`
      if (!tokenMap.has(key)) {
        tokenMap.set(key, token)
      }
    }
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalTokens: Loaded ${tokenlistTokens.length} tokens from tokenlist.json`,
      )
    }
  }

  // 5. Fallback：与 tokenlist.json 同源（listsStore）；LOCAL_MERGE_SKIP_DEFAULT_TOKENLIST=true 时跳过，避免与第 4 步重复读同一 committed 列表
  const skipDefaultListDup =
    process.env.LOCAL_MERGE_SKIP_DEFAULT_TOKENLIST === 'true' ||
    process.env.LOCAL_MERGE_SKIP_DEFAULT_TOKENLIST === '1'
  if (!skipDefaultListDup) {
    try {
      const defaultListTokens = getDefaultListTokensAsLocal()
      if (defaultListTokens.length > 0) {
        let addedCount = 0
        for (const t of defaultListTokens) {
          const key = `${t.chainId}:${t.address?.toLowerCase() || ''}`
          if (!tokenMap.has(key)) {
            tokenMap.set(key, {
              chainId: t.chainId,
              address: t.address,
              symbol: t.symbol,
              name: t.name,
              decimals: t.decimals ?? 18,
              extensions: t.extensions,
            } as LocalTokenDataSource)
            addedCount++
          }
        }
        if (addedCount > 0 && (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true')) {
          getLogger().debug(
            `localDataService.getLocalTokens: Added ${addedCount} tokens from default-token-list (fallback)`,
          )
        }
      }
    } catch (err) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('localDataService.getLocalTokens: default-token-list fallback skipped', {
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
  }

  logLocalTokenChainMergeSummary(mergeStats)

  // Convert Map to array
  allTokens.push(...tokenMap.values())

  // Filter out tokens with mismatched chain+address (e.g. Solana chain with 0x address) to prevent resolver validation errors
  const filteredTokens = filterTokensWithValidChainAddress(allTokens)
  if (filteredTokens.length < allTokens.length && process.env.VERBOSE_LOGS === 'true') {
    getLogger().debug(
      `localDataService.getLocalTokens: Filtered ${
        allTokens.length - filteredTokens.length
      } tokens with invalid chain/address`,
      {
        total: allTokens.length,
        filtered: filteredTokens.length,
      },
    )
  }

  // Cache the merged result and build projectId → tokens index (avoid full scan in TokenProject.tokens)
  cachedLocalTokens = { data: filteredTokens, timestamp: getCurrentTimestamp() }
  projectIdToTokensIndex = buildProjectIdToTokensIndex(filteredTokens)
  localTokenLookupIndex = buildLocalTokenLookupIndex(filteredTokens)
  if (context && Object.keys(context).length > 0) {
    return cachedLocalTokens.data.map((token) => ({
      ...token,
      context,
    }))
  }
  return cachedLocalTokens.data
}

/**
 * Get local tokens for a given chainId or all networks.
 * 当 chainId === 'ALL_NETWORKS' 时返回全量；否则返回该链的 token 列表。
 *
 * @param chainId - Chain ID (number | string)，或 'ALL_NETWORKS'（constants/enabledChains.ts ALL_NETWORKS_ARG）
 * @param context - Optional context for getLocalTokens
 * @returns LocalTokenDataSource[] 按链过滤或全量
 */
export function getLocalTokensByChainId(
  chainId: number | string,
  context?: Record<string, unknown>,
): LocalTokenDataSource[] {
  if (isAllNetworksRequest(chainId)) {
    return getLocalTokens(context)
  }
  const chainIdNum = typeof chainId === 'number' ? chainId : Number.parseInt(String(chainId), 10)
  if (Number.isNaN(chainIdNum) || chainIdNum < 0) {
    return []
  }
  const all = getLocalTokens(context)
  return all.filter((token: LocalTokenDataSource) => {
    // 脏数据容错：token.chain 非法枚举时，跳过该 token，而不是让整次查询抛错。
    // This keeps ranking/explore endpoints resilient when local JSON contains malformed chain values.
    let chainIdFromEnum: number | null = null
    if (token.chain != null) {
      try {
        const resolved = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
        chainIdFromEnum = resolved != null ? getChainId(resolved) : null
      } catch {
        chainIdFromEnum = null
      }
    }
    const tokenChainId = token.chainId ?? chainIdFromEnum
    return tokenChainId === chainIdNum
  })
}

/**
 * 按实际请求解析地址：null/空/占位符 → 数据层查找时解析为原生代币
 * 调用方透传请求参数，数据层负责解析，不在业务层做约定转换
 */
/** Solana Base58 is case-sensitive on-chain; EVM addresses are compared lowercase. */
function normalizeAddressForLocalLookup(chain: Chain, address: string): string {
  const trimmed = address.trim()
  return chain === ChainEnum.Solana ? trimmed : trimmed.toLowerCase()
}

/** Local lookup: Solana mints match case-insensitively (clients often lower-case Base58). */
function localAddressesEqual(
  chain: Chain,
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (a == null || b == null) {
    return a === b
  }
  if (chain === ChainEnum.Solana) {
    return a.trim().toLowerCase() === b.trim().toLowerCase()
  }
  return a === b
}

/** 仅 chain 时只传 chain（不传 address）；有 address 时传 (chain, address)。不私自转换：传 "native"/空 时按「仅 chain」查，日志不写 "native」。 */
export function getLocalToken(
  chain: Chain,
  address?: Maybe<string>,
  context?: Record<string, unknown>,
): LocalTokenDataSource | null {
  // ✅ 统一使用 validation.normalizeChain：空 chain 视为主网（与前端 getQuicknodeChainId(Mainnet) 返回 '' 一致）
  const effectiveChain = normalizeChain(chain)

  // ✅ 仅 chain 语义：空、NATIVE、0xeeee…、0x000… 等与 AddressValidator.isChainOnlyForLookup 一致，按链查原生
  const isChainOnly = AddressValidator.isChainOnlyForLookup(address)
  const effectiveAddress: Maybe<string> = isChainOnly ? undefined : address

  // ✅ 性能优化：直接传递 context，避免不必要的对象创建
  // Performance optimization: pass context directly, avoid unnecessary object creation
  const tokens = getLocalTokens(context)

  // ✅ 严格在请求的链上查找，不进行跨链映射
  // Strictly search on the requested chain, no cross-chain mapping
  // 即使前端查询的是 L1 链上的地址，也不能给 L2 链的地址
  // Even if frontend queries an address on an L1 chain, cannot return L2 chain address

  const chainId = getChainIdNumber(effectiveChain)
  if (chainId === null) {
    return null
  }

  // ✅ 按「仅 chain」或「chain+地址」查：effectiveAddress 为 undefined 时只按链匹配
  const requestAddress = effectiveAddress
  const lowerAddress =
    requestAddress == null
      ? requestAddress
      : typeof requestAddress === 'string'
      ? normalizeAddressForLocalLookup(effectiveChain, requestAddress)
      : requestAddress
  // ✅ 「仅 chain」时按 sdk-core Currency 类型精准判断：解析为 Ether/Token 后取 wrapped.address + 原生地址变体
  const addressesToTry: (string | null | undefined)[] = (() => {
    if (!isChainOnly) {
      return [lowerAddress]
    }
    const currency = currencyFromChainAndAddress(effectiveChain, undefined)
    const fromCurrency =
      currency && isNativeCurrency(currency)
        ? [currency.wrapped.address].map((a) => normalizeAddressForLocalLookup(effectiveChain, a))
        : []
    const variants = AddressValidator.getNativeVariants(effectiveChain).map((a) =>
      typeof a === 'string' ? normalizeAddressForLocalLookup(effectiveChain, a) : a,
    )
    return [lowerAddress, ...fromCurrency, ...variants]
  })()

  /**
   * Helper function to safely get chainId from token
   */
  function getTokenChainIdNumber(token: LocalTokenDataSource): number | null {
    if (token.chain) {
      const chainIdNumber = getChainIdNumber(token.chain)
      if (chainIdNumber === null) {
        return null
      }
      return chainIdNumber
    }
    if (token.chainId) {
      const chainIdNumber = Number.parseInt(String(token.chainId), 10)
      if (Number.isNaN(chainIdNumber) || chainIdNumber < 0) {
        return null
      }
      return chainIdNumber
    }
    return null
  }

  /**
   * Helper function to check if a token matches the search criteria
   *
   * ✅ 即使 getTokenChainIdNumber 返回 null，也继续尝试通过 chain 枚举和 address 匹配
   * Even if getTokenChainIdNumber returns null, continue trying to match by chain enum and address
   */
  function matchesToken(t: LocalTokenDataSource): boolean {
    const tokenChainId = getTokenChainIdNumber(t)
    const tokenChainEnum =
      t.chain != null ? (normalizeChain(t.chain as Chain) as Chain) : effectiveChain
    const tokenAddress =
      t.address != null && typeof t.address === 'string'
        ? normalizeAddressForLocalLookup(tokenChainEnum, t.address)
        : (t.address as null | undefined)
    const tokenId = t.id
    const tokenChain = t.chain

    for (const addrToTry of addressesToTry) {
      const addrToTryLower =
        typeof addrToTry === 'string'
          ? normalizeAddressForLocalLookup(effectiveChain, addrToTry)
          : addrToTry

      // ✅ 请求为 null/undefined 时：只按 chain 匹配「无 address」的 token
      if (addrToTryLower == null) {
        const tokenAddrEmpty =
          tokenAddress == null ||
          tokenAddress === '' ||
          (typeof tokenAddress === 'string' && tokenAddress.trim() === '')
        if (!tokenAddrEmpty) {
          continue
        }
        if (tokenChainId !== null && tokenChainId === chainId) {
          return true
        }
        if (tokenChain) {
          const tokenChainStr = String(tokenChain)
          const chainStr =
            typeof effectiveChain === 'string' ? effectiveChain : String(effectiveChain)
          if (tokenChainStr.toUpperCase() === chainStr.toUpperCase()) {
            return true
          }
        }
        continue
      }

      // ✅ 优先级 0: 请求参数为完整 tokenId（如 "196:native"）时，按 token.id 匹配
      if (
        addrToTryLower &&
        typeof tokenId === 'string' &&
        tokenId.toLowerCase() === (typeof addrToTryLower === 'string' ? addrToTryLower : '')
      ) {
        if (tokenChainId !== null && tokenChainId === chainId) {
          return true
        }
        if (tokenChain) {
          const tokenChainStr = String(tokenChain)
          const chainStr =
            typeof effectiveChain === 'string' ? effectiveChain : String(effectiveChain)
          if (tokenChainStr.toUpperCase() === chainStr.toUpperCase()) {
            return true
          }
        }
      }

      // ✅ 优先级 1: 通过 chainId 和 address 匹配（最可靠，但需要 chainId 不为 null）
      if (
        tokenChainId !== null &&
        tokenChainId === chainId &&
        localAddressesEqual(effectiveChain, tokenAddress, addrToTryLower)
      ) {
        return true
      }

      // ✅ 优先级 2: 通过 tokenId 格式匹配: "chainId:address"（同时检查 chainId 和 chain 枚举）
      // Priority 2: Match by tokenId format: "chainId:address" (check both chainId and chain enum)
      if (tokenId && typeof tokenId === 'string' && tokenId.includes(':')) {
        const [idChainId, idAddress] = tokenId.split(':')
        if (idChainId && idAddress) {
          const parsedChainId = Number.parseInt(String(idChainId), 10)
          const idAddressNorm = normalizeAddressForLocalLookup(effectiveChain, idAddress)

          // ✅ 检查地址是否匹配
          if (localAddressesEqual(effectiveChain, idAddressNorm, addrToTryLower)) {
            // ✅ 方式 1: 通过 chainId 匹配（最可靠）
            if (!Number.isNaN(parsedChainId) && parsedChainId === chainId) {
              return true
            }

            // ✅ 方式 2: 通过 chain 枚举匹配（即使 chainId 不匹配，也尝试匹配 chain 枚举）
            if (tokenChain) {
              const tokenChainStr = String(tokenChain)
              const chainStr =
                typeof effectiveChain === 'string' ? effectiveChain : String(effectiveChain)
              if (tokenChainStr.toUpperCase() === chainStr.toUpperCase()) {
                return true
              }
            }
          }
        }
      }

      // ✅ 优先级 3: 通过 chain 枚举和 address 匹配（即使 chainId 为 null 也能匹配）
      // Priority 3: Match by chain enum and address (can match even if chainId is null)
      // 这对于数据源中只有 chain 字段而没有 chainId 字段的情况很重要
      // This is important for cases where data source only has chain field but no chainId field
      // ✅ 修复：确保 tokenAddress 和 tokenChain 都存在才进行匹配
      // Fix: Ensure both tokenAddress and tokenChain exist before matching
      if (
        tokenAddress &&
        localAddressesEqual(effectiveChain, tokenAddress, addrToTryLower) &&
        tokenChain
      ) {
        // Compare chain values (both should be strings 'POLYGON', 'ETHEREUM', etc.)
        const tokenChainStr = String(tokenChain)
        const chainStr =
          typeof effectiveChain === 'string' ? effectiveChain : String(effectiveChain)
        if (tokenChainStr.toUpperCase() === chainStr.toUpperCase()) {
          return true
        }
      }
    }

    return false
  }

  // ✅ 优先级 1: 从 tokens 数组中查找
  // Priority 1: Search in tokens array
  if (tokens.length > 0) {
    if (!isChainOnly && typeof lowerAddress === 'string') {
      const indexed = lookupLocalTokenFromIndex(effectiveChain, chainId, lowerAddress)
      if (indexed) {
        return indexed
      }
    }
    const token = tokens.find(matchesToken)
    if (token) {
      // 仅在详细日志模式输出，减少正常情况下的日志噪音
      if (process.env.VERBOSE_LOGS === 'true') {
        const addressLabel = requestAddress == null ? '(chain only)' : String(requestAddress)
        getLogger().debug(
          `localDataService.getLocalToken: Found token in local data: ${String(
            effectiveChain,
          )}:${addressLabel}`,
          {
            tokenChainId: getTokenChainIdNumber(token) ?? 'unknown',
            tokenChain: token.chain ? String(token.chain) : 'unknown',
            tokenAddress: token.address ?? 'unknown',
            tokenId: token.id ?? 'unknown',
            requestedChainId: chainId ?? 'unknown',
            requestedChain: String(effectiveChain),
            requestedAddress: requestAddress,
            lowerAddress,
            source: 'tokens_array',
          },
        )
      }
      return token
    }
  }

  // ✅ 优先级 2: 从 pools 的 token0 和 token1 中查找
  // Priority 2: Search in pools' token0 and token1
  // 有些 token 可能只在 pools 中定义，而不在 tokens 数组中
  // Some tokens may only be defined in pools, not in the tokens array
  try {
    const pools = getLocalPoolsByChainId(chainId)
    if (pools.length > 0) {
      for (const pool of pools) {
        // 检查 token0
        if (pool.token0) {
          const token0Id = pool.token0.id
          const token0Address = pool.token0.address?.toLowerCase()

          // 从 token.id 中提取地址（格式可能是 "chainId:address"）
          let extractedToken0Address = token0Address
          if (token0Id && typeof token0Id === 'string' && token0Id.includes(':')) {
            const [, idAddress] = token0Id.split(':')
            if (idAddress) {
              extractedToken0Address = idAddress.toLowerCase()
            }
          }

          // 检查地址是否匹配
          if (extractedToken0Address && addressesToTry.includes(extractedToken0Address)) {
            // 构建 LocalTokenDataSource 对象
            const tokenFromPool: LocalTokenDataSource = {
              id: token0Id || `${chainId}:${extractedToken0Address}`,
              chain: resolveGraphqlChainFromTokenFields(pool.token0.chain) ?? effectiveChain,
              chainId,
              address: extractedToken0Address,
              decimals: pool.token0.decimals,
              name: pool.token0.name,
              symbol: pool.token0.symbol,
              standard: pool.token0.standard,
              __typename: pool.token0.__typename || 'Token',
            }

            if (process.env.VERBOSE_LOGS === 'true') {
              const addressLabel = requestAddress == null ? '(chain only)' : String(requestAddress)
              getLogger().debug(
                `localDataService.getLocalToken: Found token in pool data (token0): ${String(
                  effectiveChain,
                )}:${addressLabel}`,
                {
                  tokenChainId: chainId,
                  tokenChain: String(effectiveChain),
                  tokenAddress: extractedToken0Address,
                  tokenId: token0Id,
                  poolId: pool.id,
                  source: 'pool_token0',
                },
              )
            }
            // ✅ 性能优化：只在有 context 时才添加
            // Performance optimization: only add context if exists
            if (context && Object.keys(context).length > 0) {
              return {
                ...tokenFromPool,
                context,
              }
            }
            return tokenFromPool
          }
        }

        // 检查 token1
        if (pool.token1) {
          const token1Id = pool.token1.id
          const token1Address = pool.token1.address?.toLowerCase()

          // 从 token.id 中提取地址（格式可能是 "chainId:address"）
          let extractedToken1Address = token1Address
          if (token1Id && typeof token1Id === 'string' && token1Id.includes(':')) {
            const [, idAddress] = token1Id.split(':')
            if (idAddress) {
              extractedToken1Address = idAddress.toLowerCase()
            }
          }

          // 检查地址是否匹配
          if (extractedToken1Address && addressesToTry.includes(extractedToken1Address)) {
            // 构建 LocalTokenDataSource 对象
            const tokenFromPool: LocalTokenDataSource = {
              id: token1Id || `${chainId}:${extractedToken1Address}`,
              chain: resolveGraphqlChainFromTokenFields(pool.token1.chain) ?? effectiveChain,
              chainId,
              address: extractedToken1Address,
              decimals: pool.token1.decimals,
              name: pool.token1.name,
              symbol: pool.token1.symbol,
              standard: pool.token1.standard,
              __typename: pool.token1.__typename || 'Token',
            }

            if (process.env.VERBOSE_LOGS === 'true') {
              const addressLabel = requestAddress == null ? '(chain only)' : String(requestAddress)
              getLogger().debug(
                `localDataService.getLocalToken: Found token in pool data (token1): ${String(
                  effectiveChain,
                )}:${addressLabel}`,
                {
                  tokenChainId: chainId,
                  tokenChain: String(effectiveChain),
                  tokenAddress: extractedToken1Address,
                  tokenId: token1Id,
                  poolId: pool.id,
                  source: 'pool_token1',
                },
              )
            }
            // ✅ 性能优化：只在有 context 时才添加
            // Performance optimization: only add context if exists
            if (context && Object.keys(context).length > 0) {
              return {
                ...tokenFromPool,
                context,
              }
            }
            return tokenFromPool
          }
        }
      }
    }
  } catch (error) {
    // 如果从 pools 查找失败，继续执行后续逻辑
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalToken: Error searching in pools: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  }
  // ✅ 严格在请求的链上查找，不进行跨链映射
  // Strictly search on the requested chain, no cross-chain mapping
  // 即使前端查询的是 L1 链上的地址，也不能给 L2 链的地址
  // Even if frontend queries an address on an L1 chain, cannot return L2 chain address
  // 如果在该链上找不到，直接返回 null，不尝试其他链
  // If not found on this chain, return null directly, do not try other chains

  // ✅ 回退：若地址在 chainAddresses (ERC20_ADDRESSES) 中，返回最小 LocalTokenDataSource（仅当 address 为字符串时）
  const addrForErc20 = lowerAddress != null && typeof lowerAddress === 'string' ? lowerAddress : ''
  const erc20Symbol = addrForErc20
    ? getErc20SymbolByChainAndAddress(effectiveChain, addrForErc20)
    : null
  if (erc20Symbol) {
    const minimalToken: LocalTokenDataSource = {
      id: `${chainId}:${addrForErc20}`,
      chain: effectiveChain,
      chainId,
      address: addrForErc20,
      symbol: erc20Symbol,
      name: erc20Symbol,
      decimals: 18,
      standard: 'ERC20',
      __typename: 'Token' as const,
    }
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalToken: Found token via chainAddresses (ERC20): ${String(
          effectiveChain,
        )}:${String(requestAddress)}`,
        {
          symbol: erc20Symbol,
          source: 'chainAddresses',
        },
      )
    }
    if (context && Object.keys(context).length > 0) {
      return { ...minimalToken, context }
    }
    return minimalToken
  }

  // ✅ 如果都没找到，记录调试信息并返回 null
  // If not found in both tokens array and pools, log debug info and return null
  // 检查数据源中是否有该链的 token，以及地址是否匹配
  // ✅ 修复：使用与 tokenBatchService.ts 完全一致的过滤逻辑
  // Fix: Use exactly the same filtering logic as tokenBatchService.ts
  const tokensForChain = tokens.filter((t) => {
    // ✅ 使用与 tokenBatchService.ts 完全一致的逻辑：优先使用 chainId，如果没有则从 chain 获取
    // Use exactly the same logic as tokenBatchService.ts: prefer chainId, fallback to chain
    // tokenBatchService.ts 中的逻辑：const tokenChainId = t.chainId ? Number(t.chainId) : (t.chain ? getChainId(t.chain) : null)
    // ✅ 注意：getChainId 返回 ChainId 类型，需要转换为 number 进行比较
    // Note: getChainId returns ChainId type, need to convert to number for comparison
    let chainIdFromEnum: number | null = null
    if (t.chain) {
      try {
        const resolved = resolveGraphqlChainFromTokenFields(t.chain, t.chainId)
        chainIdFromEnum = resolved != null ? Number(getChainId(resolved)) : null
      } catch {
        chainIdFromEnum = null
      }
    }
    const tokenChainId = t.chainId ? Number(t.chainId) : chainIdFromEnum
    return tokenChainId === chainId
  })

  const lowerAddrStr = lowerAddress != null && typeof lowerAddress === 'string' ? lowerAddress : ''
  // ✅ 检查是否有完全匹配的地址（仅按实际请求 address 匹配）
  const exactAddressMatches = tokensForChain.filter(
    (t) => (t.address?.toLowerCase() ?? '') === lowerAddrStr,
  )

  // ✅ 检查是否有部分匹配的地址（仅当请求地址长度足够时）
  const partialAddressMatches =
    lowerAddrStr.length >= 8
      ? tokensForChain
          .filter((t) => {
            const tokenAddress = t.address?.toLowerCase()
            if (!tokenAddress) {
              return false
            }
            return (
              tokenAddress.slice(-8) === lowerAddrStr.slice(-8) ||
              lowerAddrStr.slice(-8) === tokenAddress.slice(-8)
            )
          })
          .slice(0, 3)
      : []

  // ✅ 检查该地址是否存在于其他链上（用于调试信息）
  // Check if address exists on other chains (for debug info)
  const addressOnOtherChains = tokens
    .filter((t) => {
      const tokenAddress = t.address?.toLowerCase()
      return tokenAddress === lowerAddrStr
    })
    .map((t) => {
      const tokenChainId = getTokenChainIdNumber(t)
      const tokenChain = t.chain ? String(t.chain) : 'unknown'
      return {
        chain: tokenChain,
        chainId: tokenChainId,
        id: t.id,
      }
    })

  const shouldLog = process.env.VERBOSE_LOGS === 'true' || process.env.NODE_ENV === 'development'
  if (shouldLog) {
    const addressLabel = requestAddress == null ? '(chain only)' : String(requestAddress)
    getLogger().debug(
      `localDataService.getLocalToken: Token not found in local data: ${String(
        effectiveChain,
      )}:${addressLabel}`,
      {
        requestedChainId: chainId,
        requestedChain: String(effectiveChain),
        requestedAddress: requestAddress,
        lowerAddress,
        totalTokens: tokens.length,
        tokensForChain: tokensForChain.length,
        exactAddressMatches: exactAddressMatches.length,
        addressOnOtherChains: addressOnOtherChains.length > 0 ? addressOnOtherChains : undefined,
        sampleTokenAddresses: tokensForChain.slice(0, 5).map((t) => ({
          address: t.address?.toLowerCase(),
          id: t.id,
          chain: t.chain ? String(t.chain) : 'unknown',
          chainId: getTokenChainIdNumber(t),
          symbol: t.symbol,
        })),
        partialAddressMatches: partialAddressMatches.map((t) => ({
          address: t.address?.toLowerCase(),
          id: t.id,
          chain: t.chain ? String(t.chain) : 'unknown',
          chainId: getTokenChainIdNumber(t),
          symbol: t.symbol,
        })),
        addressesToTry,
      },
    )
  }

  // 与 tokenBatchService 一致：EVM 合约地址在全数据源未命中时异步跑 addTokenToLocalTokens（见 localDataBackfillOnMiss）
  if (!isChainOnly && typeof lowerAddress === 'string' && /^0x[a-f0-9]{40}$/i.test(lowerAddress)) {
    void import('../../services/localDataBackfillOnMiss.js')
      .then((m) => m.scheduleLocalDataBackfillOnTokenMiss(effectiveChain, lowerAddress))
      .catch(() => {})
  }

  return null
}

/**
 * 从本地数据源获取 Token 的 market 数据（对应 schema TokenMarket 直接字段）
 * 供 tokenMarketService.getTokenMarketData 等使用，确保从本地 JSON 读取 price、totalValueLocked、priceSource、fullyDilutedValuation 等。
 *
 * @param chain - 链
 * @param address - Token 地址
 * @returns 本地 token 的 market 对象，未找到或无 market 时返回 null
 */
export function getLocalMarket(chain: Chain, address?: Maybe<string>): TokenMarket | null {
  const token = getLocalTokenForLookup(chain, address)
  const market = token?.market
  if (!market || typeof market !== 'object') {
    return null
  }
  return market as TokenMarket
}

/**
 * 统一的本地 token lookup:
 * - chain-only / native placeholder / native address -> getLocalToken(chain)
 * - 其他 token address -> getLocalToken(chain, address)
 */
export function getLocalTokenForLookup(
  chain: Chain,
  address?: Maybe<string>,
  context?: Record<string, unknown>,
): LocalTokenDataSource | null {
  const currency = currencyFromChainAndAddress(chain, address ?? undefined)
  return AddressValidator.isChainOnlyForLookup(address) ||
    (currency !== null && isNativeCurrency(currency))
    ? getLocalToken(chain, undefined, context)
    : getLocalToken(chain, address, context)
}

/**
 * Get local logo file path for a token
 * Returns the path to the local logo file if it exists, null otherwise
 *
 * @param chain - Chain enum value
 * @param address - Token address
 * @returns Path to local logo file (PNG or SVG) or null if not found
 */
/**
 * Helper function to safely convert ChainId enum to number
 * ChainId from @uniswap/sdk-core is a number enum
 */
export function getChainIdNumber(chain: Chain | number | string): number | null {
  const resolved =
    typeof chain === 'string' || typeof chain === 'number'
      ? resolveGraphqlChainFromTokenFields(chain)
      : chain
  if (!resolved) {
    return null
  }
  try {
    const chainId = getChainId(resolved)
    if (chainId === null) {
      return null
    }
    return Number(chainId)
  } catch {
    // Legacy labels / unmapped GraphQL Chain must not crash token/pool lookups.
    return null
  }
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 在目录中按 basename 动态查找图片文件，避免硬编码扩展名集合。
 * 例如 basename=1_0xabc... 时，匹配 1_0xabc....png / .svg / .webp 等任意后缀。
 */
function tryLogoByBasePath(basePath: string): string | null {
  const dir = path.dirname(basePath)
  const baseName = path.basename(basePath)
  if (!fs.existsSync(dir)) {
    return null
  }

  const matcher = new RegExp(`^${escapeRegex(baseName)}\\.[a-z0-9]+$`, 'i')
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || !matcher.test(entry.name)) {
      continue
    }
    const candidate = path.join(dir, entry.name)
    if (fs.statSync(candidate).size > 0) {
      return candidate
    }
  }
  return null
}

function tryLogoByBase(base: string): string | null {
  return tryLogoByBasePath(path.join(TOKEN_LOGOS_DIR, base))
}

/** 检查 URL 对应的本地文件是否存在（URL 结构目录） */
function tryLogoByUrl(logoUrl: string): string | null {
  const basePath = urlToLocalPath(logoUrl, WEB_DATA_DIR)
  if (!basePath) {
    return null
  }
  const baseWithoutExt = basePath.replace(/\.(png|jpg|jpeg|svg|webp)$/i, '')
  return tryLogoByBasePath(baseWithoutExt)
}

export function getLocalLogoPath(chain: Chain, address: string): string | null {
  try {
    const chainIdNumber = getChainIdNumber(chain)
    if (chainIdNumber === null) {
      return null
    }
    if (typeof address !== 'string' || address.trim() === '') {
      return null
    }
    const localAddress = address.toLowerCase()

    // 1) 优先：从 chain_logo_uris / logo_uris / coingecko_uris 解析 URL，检查 URL 结构目录
    const logoUrl = resolveLogoUrlFromJson(chainIdNumber, address)
    if (logoUrl) {
      const urlPath = tryLogoByUrl(logoUrl)
      if (urlPath) {
        return urlPath
      }
    }

    // 2) 回退：chainId_address 格式（token-logos/ 子目录，向后兼容）
    const chainAddrBase = `${chainIdNumber}_${localAddress}`
    const chainAddrPath = tryLogoByBase(chainAddrBase)
    if (chainAddrPath) {
      return chainAddrPath
    }

    // 3) 回退：按 symbol 查找（usdt.png、eth.png 等）
    const symbol =
      getLocalTokenForLookup(chain, address)?.symbol?.trim() ||
      getErc20SymbolByChainAndAddress(chain, address)
    if (symbol) {
      const symbolBase = symbol.toLowerCase().trim()
      const symbolPath = tryLogoByBase(symbolBase)
      if (symbolPath) {
        return symbolPath
      }
    }

    return null
  } catch (error) {
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalLogoPath: Failed to get local logo path: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
    return null
  }
}

/**
 * Batch get local logo file paths for multiple tokens
 * Returns a map of token ID (chain:address) to logo file path
 *
 * @param tokens - Array of token identifiers (chain + address)
 * @returns Map of token ID to logo file path (or null if not found)
 *
 * @example
 * ```typescript
 * const logoPaths = batchGetLocalLogoPaths([
 *   { chain: 'ETHEREUM', address: '0x...' },
 *   { chain: 'POLYGON', address: '0x...' },
 * ])
 * ```
 */
export function batchGetLocalLogoPaths(
  tokens: Array<{ chain: Chain; address: string; id?: string }>,
): Map<string, string | null> {
  const results = new Map<string, string | null>()

  if (tokens.length === 0) {
    return results
  }

  // 批量处理，使用同步操作以提高性能
  for (const token of tokens) {
    const tokenId = token.id || `${token.chain}:${token.address}`
    try {
      const logoPath = getLocalLogoPath(token.chain, token.address)
      results.set(tokenId, logoPath)
    } catch (error) {
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `localDataService.batchGetLocalLogoPaths: Failed to get local logo path for ${tokenId}`,
          {
            error: error instanceof Error ? error.message : String(error),
          },
        )
      }
      results.set(tokenId, null)
    }
  }

  return results
}

/** 将 64/66 字符 poolId 规范为 66 字符 (0x + 64 hex)，用于映射键 */
function normalizePoolId64ForMap(poolId: string): string | null {
  const t = poolId.trim().toLowerCase()
  if (/^0x[a-f0-9]{64}$/.test(t)) {
    return t
  }
  if (/^0x[a-f0-9]{62}$/.test(t)) {
    return '0x00' + t.slice(2)
  }
  return null
}

function protocolForPoolSanitize(pool: LocalPoolDataSource): 'V2' | 'V3' | 'V4' {
  const pv = String(pool.protocolVersion ?? 'V3').toUpperCase()
  if (pv === 'V2' || pv === 'V3' || pv === 'V4') {
    return pv
  }
  return 'V3'
}

function resolvePoolChainIdForDedupe(pool: LocalPoolDataSource): number | null {
  if (pool.chainId != null) {
    const parsed =
      typeof pool.chainId === 'number' ? pool.chainId : Number.parseInt(String(pool.chainId), 10)
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed
    }
  }
  if (pool.chain != null) {
    try {
      const n = getChainIdNumber(pool.chain as Chain)
      if (n !== null && n >= 0) {
        return n
      }
    } catch {
      // ignore
    }
  }
  if (pool.id && typeof pool.id === 'string') {
    const [idChainId] = pool.id.split(':')
    if (idChainId) {
      const parsedChainId = Number.parseInt(String(idChainId), 10)
      if (!Number.isNaN(parsedChainId) && parsedChainId >= 0) {
        return parsedChainId
      }
    }
  }
  return null
}

/**
 * 合并 unified 与 localPools.json 时的去重键：chainId + 池合约地址（或规范 poolId / 完整 id）。
 * unified 中的条目优先保留；文件侧重复键跳过。
 */
function getLocalPoolDedupeKey(pool: LocalPoolDataSource): string | null {
  const cid = resolvePoolChainIdForDedupe(pool)
  if (cid == null) {
    return null
  }

  const pv = protocolForPoolSanitize(pool)
  if (pool.address && typeof pool.address === 'string') {
    const sanitized =
      AddressValidator.sanitizePool(pool.address, pv) || AddressValidator.sanitize(pool.address)
    if (sanitized) {
      return `${cid}:${sanitized.toLowerCase()}`
    }
  }

  if (pool.id && typeof pool.id === 'string') {
    const idTrim = pool.id.trim()
    if (/^0x[a-fA-F0-9]{40}$/i.test(idTrim)) {
      return `${cid}:${idTrim.toLowerCase()}`
    }
    const id64 = normalizePoolId64ForMap(idTrim)
    if (id64) {
      return `${cid}:${id64}`
    }
  }

  if ('poolId' in pool && pool.poolId && typeof pool.poolId === 'string') {
    const id64 = normalizePoolId64ForMap(pool.poolId)
    if (id64) {
      return `${cid}:${id64}`
    }
  }

  if (pool.id && typeof pool.id === 'string' && pool.id.trim()) {
    return `${cid}:${pool.id.trim().toLowerCase()}`
  }

  return null
}

function mergePoolArraysPreferFirst(
  primary: LocalPoolDataSource[],
  secondary: LocalPoolDataSource[],
): LocalPoolDataSource[] {
  const seen = new Set<string>()
  const out: LocalPoolDataSource[] = []
  for (const p of primary) {
    const k = getLocalPoolDedupeKey(p)
    if (k) {
      seen.add(k)
    }
    out.push(p)
  }
  for (const p of secondary) {
    const k = getLocalPoolDedupeKey(p)
    if (k != null && seen.has(k)) {
      continue
    }
    if (k != null) {
      seen.add(k)
    }
    out.push(p)
  }
  return out
}

/**
 * Get all pools from unifiedDataSource.json 与 localPools.json（合并，localPools 优先去重）。
 * 各链池数据请通过 `yarn generate:local-pools-data`（generateLocalPoolsData.ts）写入上述文件；不再读取 pools-*.json。
 *
 * ✅ V3/V4：返回前就地规范化每条池子的 `tick`，使其与由 sqrtPrice / 价格推导的 sqrtRatioX96 满足 v3-sdk PRICE_BOUNDS，
 * 与链上 slot0 语义一致；不改写磁盘 JSON，仅统一内存中的本地数据源供 GraphQL / quote / 多跳共用。
 */
export function getLocalPools(): LocalPoolDataSource[] {
  const unifiedData = getUnifiedDataSource()
  const unifiedPools = unifiedData?.pools && unifiedData.pools.length > 0 ? unifiedData.pools : []

  const entry = readJsonFile(
    LOCAL_POOLS_PATH,
    poolsCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  const filePools = entry?.data ?? []
  if (entry) {
    poolsCache = entry
  }

  const unifiedMtimeMs = unifiedDataSourceCache?.sourceMtimeMs
  const localPoolsMtimeMs = poolsCache?.sourceMtimeMs
  if (
    LOCAL_DATA_MEMORY_CACHE_ENABLED &&
    normalizedLocalPoolsCache &&
    normalizedLocalPoolsCache.unifiedMtimeMs === unifiedMtimeMs &&
    normalizedLocalPoolsCache.localPoolsMtimeMs === localPoolsMtimeMs &&
    poolsByChainIdIndex
  ) {
    return normalizedLocalPoolsCache.pools
  }

  let pools: LocalPoolDataSource[]
  if (unifiedPools.length > 0 && filePools.length > 0) {
    // localPools.json (from generate:local-pools-data) wins over stale unified rows for volume24h/TVL fields
    pools = mergePoolArraysPreferFirst(filePools, unifiedPools)
  } else if (unifiedPools.length > 0) {
    pools = unifiedPools
  } else {
    pools = filePools
  }

  normalizeLocalPoolsV3V4TicksInPlace(pools)
  if (LOCAL_DATA_MEMORY_CACHE_ENABLED) {
    rebuildPoolsByChainIdIndex(pools)
    normalizedLocalPoolsCache = {
      pools,
      unifiedMtimeMs,
      localPoolsMtimeMs,
    }
  }
  return pools
}

/**
 * V2/V3 poolId (64-char) → address (42-char) 映射
 * 用于数据源中仅有 64 字符 id 的 V2/V3 池解析出 42 字符 address。
 * 来源：(1) unifiedDataSource.poolIdToAddress[chainId]；(2) 从 pools 中推导：同链 V2/V3 且同时有 42 字符 address 与 64 字符 id 的条目。
 *
 * @param chainId - 链 ID (number)
 * @returns poolId (66-char normalized) → address (42-char) 的映射
 */
export function getPoolIdToAddressMap(chainId: number): Record<string, string> {
  // Ensure unified data is loaded so we can use its file mtime as invalidation signal.
  const unifiedData = getUnifiedDataSource()

  const unifiedMtimeMs =
    unifiedDataSourceCache?.sourceMtimeMs ??
    (() => {
      try {
        const p = getResolvedUnifiedDataSourcePath()
        return fs.existsSync(p) ? fs.statSync(p).mtimeMs : undefined
      } catch {
        return undefined
      }
    })()

  if (LOCAL_DATA_MEMORY_CACHE_ENABLED && unifiedMtimeMs != null) {
    const cached = poolIdToAddressMapCacheByChainId.get(chainId)
    if (cached && cached.sourceMtimeMs === unifiedMtimeMs) {
      return cached.data
    }
  }

  const pools = unifiedData?.pools ?? []
  const result = buildPoolIdToAddressMapForChain(pools, chainId, {
    baseMap: unifiedData?.poolIdToAddress?.[String(chainId)],
  })

  if (LOCAL_DATA_MEMORY_CACHE_ENABLED && unifiedMtimeMs != null) {
    poolIdToAddressMapCacheByChainId.set(chainId, {
      data: result,
      timestamp: getCurrentTimestamp(),
      sourceMtimeMs: unifiedMtimeMs,
    })
  }

  return result
}

/**
 * Get pools by chainId from localPools.json
 *
 * 🎯 完整处理所有链的 pool 数据
 * Complete handling of pool data for all chains
 *
 * ✅ 支持多种 chainId 格式：
 * - 从 pool.chain 枚举值获取 chainId（优先）
 * - 从 pool.chainId 数字/字符串获取 chainId
 * - 从 pool.id 格式 "chainId:address" 解析 chainId
 *
 * ✅ 与 getLocalToken 保持一致的实现模式
 * ✅ 与 chainAddresses.ts 和 validation.ts 保持一致
 * Consistent implementation pattern with getLocalToken
 * Consistent with chainAddresses.ts and validation.ts
 *
 * ✅ 支持所有在 SUPPORTED_CHAINS_FOR_LOCAL_DATA 中定义的链：
 * - Ethereum (1), Unichain (130), Polygon (137), Arbitrum (42161), Optimism (10)
 * - Base (8453), BNB (56), Blast (81457), Avalanche (43114), Celo (42220)
 * - Worldchain (480), Soneium (1868), Zora (7777777), ZkSync (324)
 *
 * @param chainId - Chain ID (number) 或 'ALL_NETWORKS'（constants/enabledChains.ts ALL_NETWORKS_ARG）表示全量
 * @returns Array of LocalPoolDataSource matching the chainId, or all pools when chainId === 'ALL_NETWORKS'
 */
export function getLocalPoolsByChainId(chainId: number | string): LocalPoolDataSource[] {
  // ✅ 全部网络：直接返回全量，由调用方做展示/聚合
  if (isAllNetworksRequest(chainId)) {
    return getLocalPools()
  }

  const chainIdNum = typeof chainId === 'number' ? chainId : Number.parseInt(String(chainId), 10)
  if (!chainIdNum || chainIdNum < 0 || Number.isNaN(chainIdNum)) {
    getLogger().debug('localDataService.getLocalPoolsByChainId: Invalid chainId', { chainId })
    return []
  }

  // Warm index hit: avoid getLocalPools() (which previously re-normalized every call).
  if (
    LOCAL_DATA_MEMORY_CACHE_ENABLED &&
    poolsByChainIdIndex &&
    normalizedLocalPoolsCache &&
    normalizedLocalPoolsCache.unifiedMtimeMs === unifiedDataSourceCache?.sourceMtimeMs &&
    normalizedLocalPoolsCache.localPoolsMtimeMs === poolsCache?.sourceMtimeMs
  ) {
    return poolsByChainIdIndex.get(chainIdNum) ?? []
  }

  const pools = getLocalPools()
  if (pools.length === 0) {
    return []
  }

  if (LOCAL_DATA_MEMORY_CACHE_ENABLED && poolsByChainIdIndex) {
    return poolsByChainIdIndex.get(chainIdNum) ?? []
  }

  /**
   * Helper function to safely get chainId from pool
   * Similar to getTokenChainIdNumber in getLocalToken
   *
   * ✅ 支持所有链的 chainId 获取方式
   * Supports all chain chainId retrieval methods
   */
  function getPoolChainIdNumber(pool: LocalPoolDataSource): number | null {
    // ✅ 优先级 1: 从 pool.chain 枚举值获取 chainId（最可靠）
    // Priority 1: Get chainId from pool.chain enum (most reliable)
    if (pool.chain) {
      try {
        const chainIdNumber = getChainIdNumber(pool.chain)
        if (chainIdNumber !== null && chainIdNumber >= 0) {
          return chainIdNumber
        }
      } catch (error) {
        // 如果从 chain 枚举获取失败，继续尝试其他方式
        // If getting from chain enum fails, continue trying other methods
        getLogger().debug(
          'localDataService.getLocalPoolsByChainId: Failed to get chainId from pool.chain',
          {
            chain: String(pool.chain),
            error: error instanceof Error ? error.message : String(error),
          },
        )
      }
    }

    // ✅ 优先级 2: 从 pool.chainId 获取（可能是数字或字符串）
    // Priority 2: Get from pool.chainId (may be number or string)
    if (pool.chainId !== undefined && pool.chainId !== null) {
      const chainIdNumber = Number.parseInt(String(pool.chainId), 10)
      if (!Number.isNaN(chainIdNumber) && chainIdNumber >= 0) {
        return chainIdNumber
      }
    }

    // ✅ 优先级 3: 从 pool.id 格式 "chainId:address" 解析
    // Priority 3: Parse from pool.id format "chainId:address"
    if (pool.id && typeof pool.id === 'string') {
      const [idChainId] = pool.id.split(':')
      if (idChainId) {
        const parsedChainId = Number.parseInt(String(idChainId), 10)
        if (!Number.isNaN(parsedChainId) && parsedChainId >= 0) {
          return parsedChainId
        }
      }
    }

    return null
  }

  // ✅ 过滤 pools，支持多种 chainId 格式
  // Filter pools, supporting multiple chainId formats
  const filtered = pools.filter((pool: LocalPoolDataSource) => {
    const poolChainId = getPoolChainIdNumber(pool)
    if (poolChainId === null) {
      return false
    }
    return poolChainId === chainIdNum
  })

  // ✅ 日志记录（仅在开发模式或详细日志模式下）
  // Logging (only in development mode or verbose logging mode)
  if (filtered.length === 0) {
    // Log when no pools found (this is expected for some chains that don't have local data)
    // Use debug level to reduce log noise - this is normal fallback behavior
    const logData = {
      chainId: String(chainIdNum),
      totalPools: pools.length,
      filteredCount: filtered.length,
      // Show unmatched samples to help debug which chains have data
      unmatchedSamples:
        pools.length > 0
          ? pools
              .slice(0, 3)
              .map((p: LocalPoolDataSource) => {
                const pChainId = getPoolChainIdNumber(p)
                return {
                  chainId: pChainId ?? 'unknown',
                  chain: p.chain ? String(p.chain) : 'unknown',
                  protocolVersion: p.protocolVersion,
                }
              })
              .filter((s: { chainId: number | string }) => s.chainId !== String(chainIdNum))
          : undefined,
      supportedChains: SUPPORTED_CHAINS_FOR_LOCAL_DATA.map((c) => {
        try {
          const cId = getChainIdNumber(c)
          return { chain: String(c), chainId: cId }
        } catch {
          return { chain: String(c), chainId: null }
        }
      }),
      note: 'This is expected behavior. Local data may not have pools for all chains. System will fallback to subgraph or other data sources.',
    }

    // Use debug level instead of info to reduce log noise
    // This is normal behavior when local data doesn't have pools for a specific chain
    if (!loggedGetLocalPoolsByChainIdChainIds.has(chainIdNum)) {
      loggedGetLocalPoolsByChainIdChainIds.add(chainIdNum)
      getLogger().debug(
        'localDataService.getLocalPoolsByChainId: No pools found for chainId (will fallback to other data sources)',
        logData,
      )
    }
  } else {
    // ✅ 按 chainId 过滤后剩余池数量：同一进程内每个 chainId 只打一条，便于排查各链本地池数量
    if (!loggedGetLocalPoolsByChainIdChainIds.has(chainIdNum)) {
      loggedGetLocalPoolsByChainIdChainIds.add(chainIdNum)
      getLogger().debug(
        `localDataService.getLocalPoolsByChainId: Filtered pools by chainId (chainId=${chainIdNum}, poolsCount=${filtered.length})`,
        { chainId: chainIdNum, poolsCount: filtered.length },
      )
    }
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('localDataService.getLocalPoolsByChainId: Filtered pools (verbose)', {
        chainId: String(chainIdNum),
        totalPools: pools.length,
        filteredCount: filtered.length,
        matchedSamples: filtered.slice(0, 3).map((p: LocalPoolDataSource) => {
          const pChainId = getPoolChainIdNumber(p)
          return {
            chainId: pChainId ?? 'unknown',
            chain: p.chain ? String(p.chain) : 'unknown',
            protocolVersion: p.protocolVersion,
            poolId: p.id,
          }
        }),
      })
    }
  }

  return filtered
}

/**
 * Get pool by chain and address from localPools.json
 *
 * 🎯 完整处理所有链的 pool 数据，包括包含原生代币的池子
 * Complete handling of pool data for all chains, including pools with native tokens
 *
 * ✅ 支持多种 pool 标识格式：
 * - pool.id 直接匹配
 * - pool.id 格式 "chainId:address" 匹配
 * - pool.address（V2/V3）与请求地址匹配
 * - pool.poolId（V4 池哈希）与请求字符串匹配
 *
 * @param chainId - Chain ID (number)
 * @param poolAddress - Pool 合约地址或 V4 poolId（字符串）
 * @returns LocalPoolDataSource matching the chainId and poolAddress, or null if not found
 */
export function getLocalPool(chainId: number, poolAddress: string): LocalPoolDataSource | null {
  if (typeof poolAddress !== 'string' || poolAddress.trim() === '') {
    return null
  }
  const pools = getLocalPoolsByChainId(chainId)
  if (pools.length === 0) {
    return null
  }

  const lowerAddress = poolAddress.toLowerCase()

  if (LOCAL_DATA_MEMORY_CACHE_ENABLED && poolByLookupKeyIndex) {
    const byChain = poolByLookupKeyIndex.get(chainId)
    if (byChain) {
      return (
        byChain.get(lowerAddress) || byChain.get(`${chainId.toString()}:${lowerAddress}`) || null
      )
    }
  }

  const pool = pools.find((p: LocalPoolDataSource) => {
    const poolId = p.id?.toLowerCase()
    const poolAddr = p.address?.toLowerCase()
    const v4PoolId = p.poolId?.toLowerCase()
    return (
      poolId === lowerAddress ||
      poolId === `${chainId.toString()}:${lowerAddress}` ||
      poolAddr === lowerAddress ||
      (v4PoolId !== undefined && v4PoolId !== '' && v4PoolId === lowerAddress)
    )
  })

  // Only log when pool is found (to reduce log noise)
  // Unfound pools are expected in many cases, so we don't log them
  if (pool) {
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalPool: Found pool in local data: ${chainId.toString()}:${poolAddress}`,
      )
    }
  }

  return pool || null
}

/**
 * 本地 V3PoolTick 项（与 GraphQL schema V3PoolTick 一致）
 */
export type LocalV3PoolTick = {
  id: string
  tickIdx: number | null
  liquidityGross: string
  liquidityNet: string
  price0: string
  price1: string
}

/**
 * Get pool ticks from local data (unifiedDataSource / localPools).
 * 与 GraphQL schema V3Pool.ticks(skip, first): [V3PoolTick] 参数与类型一致。
 *
 * @param chainId - Chain ID (number)
 * @param poolAddress - Pool address (string)
 * @returns Array of ticks matching V3PoolTick schema, or null if not in local data
 */
export function getLocalPoolTicks(chainId: number, poolAddress: string): LocalV3PoolTick[] | null {
  if (typeof poolAddress !== 'string' || poolAddress.trim() === '') {
    return null
  }
  const pool = getLocalPool(chainId, poolAddress)
  const ticks = pool?.ticks
  if (!Array.isArray(ticks) || ticks.length === 0) {
    return null
  }
  const poolIdLower = poolAddress.toLowerCase()
  return ticks.map((t, i) => {
    const tickIdx =
      t.tickIdx !== undefined && t.tickIdx !== null
        ? typeof t.tickIdx === 'number'
          ? t.tickIdx
          : parseInt(String(t.tickIdx), 10)
        : (t as { tick?: number } & typeof t).tick != null
        ? typeof (t as { tick?: number }).tick === 'number'
          ? (t as { tick: number }).tick
          : parseInt(String((t as { tick?: number }).tick), 10)
        : null
    const tickIdxNum = tickIdx !== null && !isNaN(tickIdx) ? tickIdx : i
    const id = t.id ?? `v3Tick:${poolIdLower}:${tickIdxNum}`
    return {
      id,
      tickIdx: tickIdx !== null && !isNaN(tickIdx) ? tickIdx : null,
      liquidityGross: (t.liquidityGross != null ? String(t.liquidityGross) : '0').trim() || '0',
      liquidityNet: (t.liquidityNet != null ? String(t.liquidityNet) : '0').trim() || '0',
      price0: (t.price0 != null ? String(t.price0) : '0').trim() || '0',
      price1: (t.price1 != null ? String(t.price1) : '0').trim() || '0',
    }
  })
}

/**
 * Get pools for a token pair from localPools.json
 *
 * 🎯 完整处理所有链的 pool 数据，包括包含原生代币的池子
 * Complete handling of pool data for all chains, including pools with native tokens
 *
 * ✅ 支持原生代币的所有地址变体：
 * - 对于原生代币，尝试所有地址变体（0x0000..., DEFAULT_NATIVE_ADDRESS, 链特定地址等）
 * - 对于普通代币，直接匹配地址
 *
 * ✅ 与 getLocalToken 保持一致的实现模式
 * Consistent implementation pattern with getLocalToken
 *
 * @param chainId - Chain ID (number)
 * @param token0Address - Token0 address (string)
 * @param token1Address - Token1 address (string)
 * @returns Array of LocalPoolDataSource matching the token pair
 */
/** Extract token address from pool token (address or "CHAIN:address" id). */
function getPoolTokenAddress(token: LocalPoolDataSource['token0'] | undefined): string | null {
  if (!token) {
    return null
  }
  const addr = token.address?.trim()
  if (addr) {
    return addr.toLowerCase()
  }
  const id = token.id?.trim()
  if (id && id.includes(':')) {
    const part = id.split(':')[1]?.trim()
    if (part) {
      return part.toLowerCase()
    }
  }
  if (id && /^0x[a-fA-F0-9]{40}$/.test(id)) {
    return id.toLowerCase()
  }
  return null
}

export function getLocalPoolsForTokenPair(
  chainId: number | string,
  token0Address: string,
  token1Address: string,
): LocalPoolDataSource[] {
  const normalizedChainId =
    typeof chainId === 'number' ? chainId : Number.parseInt(String(chainId), 10)
  if (!Number.isFinite(normalizedChainId)) {
    return []
  }

  const pools = getLocalPoolsByChainId(normalizedChainId)
  if (pools.length === 0) {
    return []
  }

  const lowerToken0 = token0Address.toLowerCase()
  const lowerToken1 = token1Address.toLowerCase()

  // ✅ 获取链枚举值（用于原生代币地址变体处理）
  // Get chain enum value (for native token address variant handling)
  const chain = getChainFromChainId(normalizedChainId)
  if (!chain) {
    // Fast path: token-pair index lookup when chain enum is unavailable.
    if (LOCAL_DATA_MEMORY_CACHE_ENABLED && poolsByTokenPairIndex) {
      const byChain = poolsByTokenPairIndex.get(normalizedChainId)
      if (byChain) {
        const indexed = byChain.get(buildTokenPairKey(lowerToken0, lowerToken1))
        if (indexed) {
          return indexed
        }
      }
    }
    // 如果无法获取链枚举值，使用地址匹配（池子 token 从 address 或 id 解析）
    // If cannot get chain enum, use address matching (pool token from address or id)
    return pools.filter((pool: LocalPoolDataSource) => {
      const poolToken0 = getPoolTokenAddress(pool.token0)
      const poolToken1 = getPoolTokenAddress(pool.token1)
      if (!poolToken0 || !poolToken1) {
        return false
      }
      return (
        (poolToken0 === lowerToken0 && poolToken1 === lowerToken1) ||
        (poolToken0 === lowerToken1 && poolToken1 === lowerToken0)
      )
    })
  }

  // ✅ 使用 sdk-core WETH9 作为 native/wrapped 权威来源，与 packages/sdk-core 一致，避免硬编码导致池匹配失败
  const { nativeAddress: nativeAddr, wrappedAddress: wrappedAddr } =
    getNativeAndWrappedAddressesForPoolMatching(normalizedChainId)
  const addNativeWrappedVariants = (addr: string): string[] => {
    const lower = addr.toLowerCase()
    const set = new Set<string>([lower])
    if (lower === nativeAddr || lower === wrappedAddr) {
      set.add(nativeAddr)
      set.add(wrappedAddr)
    }
    return Array.from(set)
  }
  const token0AddressesToTry = addNativeWrappedVariants(token0Address)
  const token1AddressesToTry = addNativeWrappedVariants(token1Address)

  // Fast path: query token-pair index by all variant combinations.
  if (LOCAL_DATA_MEMORY_CACHE_ENABLED && poolsByTokenPairIndex) {
    const byChain = poolsByTokenPairIndex.get(normalizedChainId)
    if (byChain) {
      const merged = new Set<LocalPoolDataSource>()
      for (const a of token0AddressesToTry) {
        for (const b of token1AddressesToTry) {
          const hit = byChain.get(buildTokenPairKey(a, b))
          if (!hit) {
            continue
          }
          for (const p of hit) {
            merged.add(p)
          }
        }
      }
      if (merged.size > 0) {
        return Array.from(merged)
      }
    }
  }

  // ✅ 直接按 token0/token1 地址匹配池子
  // Filter pools by token0/token1 address (direct match)
  return pools.filter((pool: LocalPoolDataSource) => {
    const poolToken0 = getPoolTokenAddress(pool.token0)
    const poolToken1 = getPoolTokenAddress(pool.token1)

    if (!poolToken0 || !poolToken1) {
      return false
    }

    // ✅ 检查 token0 和 token1 是否匹配（直接按地址匹配）
    // Check if token0 and token1 match (direct address match)
    const token0Matches =
      token0AddressesToTry.includes(poolToken0) ||
      token0AddressesToTry.some((addr) => addr === poolToken0)
    const token1Matches =
      token1AddressesToTry.includes(poolToken1) ||
      token1AddressesToTry.some((addr) => addr === poolToken1)

    // ✅ 正向匹配：token0-token1
    // Forward match: token0-token1
    if (token0Matches && token1Matches) {
      return true
    }

    // ✅ 反向匹配：token1-token0（池子中的 token 顺序可能相反）
    // Reverse match: token1-token0 (pool token order may be reversed)
    const token0ReverseMatches =
      token0AddressesToTry.includes(poolToken1) ||
      token0AddressesToTry.some((addr) => addr === poolToken1)
    const token1ReverseMatches =
      token1AddressesToTry.includes(poolToken0) ||
      token1AddressesToTry.some((addr) => addr === poolToken0)

    return token0ReverseMatches && token1ReverseMatches
  })
}

export function getLocalPoolsForTokenPairByVersion(
  chainId: number | string,
  token0Address: string,
  token1Address: string,
  version: 'V2' | 'V3' | 'V4',
): LocalPoolDataSource[] {
  const normalizedChainId =
    typeof chainId === 'number' ? chainId : Number.parseInt(String(chainId), 10)
  if (!Number.isFinite(normalizedChainId)) {
    return []
  }

  const chainPools = getLocalPoolsByChainId(normalizedChainId)
  if (chainPools.length === 0) {
    return []
  }

  const { nativeAddress: nativeAddr, wrappedAddress: wrappedAddr } =
    getNativeAndWrappedAddressesForPoolMatching(normalizedChainId)
  const addNativeWrappedVariants = (addr: string): string[] => {
    const lower = addr.toLowerCase()
    const set = new Set<string>([lower])
    if (lower === nativeAddr || lower === wrappedAddr) {
      set.add(nativeAddr)
      set.add(wrappedAddr)
    }
    return Array.from(set)
  }
  const token0AddressesToTry = addNativeWrappedVariants(token0Address)
  const token1AddressesToTry = addNativeWrappedVariants(token1Address)

  if (LOCAL_DATA_MEMORY_CACHE_ENABLED && poolsByTokenPairAndVersionIndex) {
    const byChain = poolsByTokenPairAndVersionIndex.get(normalizedChainId)
    if (byChain) {
      const merged = new Set<LocalPoolDataSource>()
      for (const a of token0AddressesToTry) {
        for (const b of token1AddressesToTry) {
          const byVersion = byChain.get(buildTokenPairKey(a, b))
          const hit = byVersion?.get(version)
          if (!hit) {
            continue
          }
          for (const p of hit) {
            merged.add(p)
          }
        }
      }
      if (merged.size > 0) {
        return Array.from(merged)
      }
    }
  }

  // Fallback keeps behavior parity when index disabled/missed.
  const pools = getLocalPoolsForTokenPair(normalizedChainId, token0Address, token1Address)
  return pools.filter((p) => (p.protocolVersion ?? '').toUpperCase() === version)
}

/**
 * Get all transactions from unifiedDataSource.transactions + localTransactions.json
 * Priority: unifiedDataSource.transactions first (so data in unified is found), then merge from localTransactions.json.
 * This ensures data in unifiedDataSource.json is used and avoids "data exists but not found".
 * Merged result is cached (LocalinMemoryCache.TTL_60_SEC_MS) so v2/v3/v4 transaction resolvers don't each re-merge 18k+ items.
 */
export function getLocalTransactions(): LocalTransactionDataSource[] {
  const now = getCurrentTimestamp()
  if (isInMemoryCacheValid(localTransactionsMergedCache, TTL_60_SEC_MS)) {
    return localTransactionsMergedCache!.data
  }

  const unifiedData = getUnifiedDataSource()
  const fromUnified = unifiedData?.transactions ?? []

  const entry = readJsonFile(
    LOCAL_TRANSACTIONS_PATH,
    transactionsCache,
    ChainEnum.Ethereum,
    'transactions',
  )
  const fromFile = entry?.data ?? []
  if (entry) {
    transactionsCache = entry
  }

  let merged: LocalTransactionDataSource[]
  if (fromUnified.length === 0) {
    merged = fromFile
  } else if (fromFile.length === 0) {
    merged = fromUnified
  } else {
    // Merge: unified first, then file entries whose id/hash are not already in unified (dedupe by id)
    const unifiedIds = new Set(
      fromUnified
        .map((t) => (t.id || t.hash || t.transactionHash || '').toLowerCase())
        .filter(Boolean),
    )
    const fromFileOnly = fromFile.filter((t) => {
      const id = (t.id || t.hash || t.transactionHash || '').toLowerCase()
      return id ? !unifiedIds.has(id) : true
    })
    merged = [...fromUnified, ...fromFileOnly]
  }

  merged = dedupeLocalTransactionsByHash(merged)

  localTransactionsMergedCache = { data: merged, timestamp: now }
  return merged
}

/**
 * Get transactions by chain from localTransactions.json.
 * Result is cached by chain (60s) so v2/v3/v4 resolvers for the same chain share one chain filter.
 */
export function getLocalTransactionsByChain(chain: Chain): LocalTransactionDataSource[] {
  const chainKey = String(chain)
  const now = getCurrentTimestamp()
  const cached = transactionsByChainCache.get(chainKey)
  if (isInMemoryCacheValid(cached, TTL_60_SEC_MS)) {
    return cached!.data
  }

  const transactions = getLocalTransactions()
  if (transactions.length === 0) {
    transactionsByChainCache.set(chainKey, { data: [], timestamp: now })
    return []
  }

  const chainId = getChainId(chain)
  const filtered = dedupeLocalTransactionsByHash(
    transactions.filter(
      (tx: LocalTransactionDataSource) => tx.chain === chain || tx.chainId === chainId,
    ),
  )
  transactionsByChainCache.set(chainKey, { data: filtered, timestamp: now })
  return filtered
}

/**
 * Get transactions by chain and version (V2, V3, V4) from unifiedDataSource.transactions + localTransactions.json.
 * Results are cached by (chain, version) for TTL_60_SEC_MS (60s) to avoid re-scanning 18k+ items on every request.
 */
export function getLocalTransactionsByChainAndVersion(
  chain: Chain,
  version: 'V2' | 'V3' | 'V4',
): LocalTransactionDataSource[] {
  const cacheKey = `${String(chain)}:${version}`
  const now = getCurrentTimestamp()
  const cached = transactionsByChainVersionCache.get(cacheKey)
  if (isInMemoryCacheValid(cached, TTL_60_SEC_MS)) {
    return cached!.data
  }

  const chainId = getChainId(chain)
  const chainTransactions = getLocalTransactionsByChain(chain)

  if (shouldSampleDebug()) {
    getLogger().debug(
      'localDataService.getLocalTransactionsByChainAndVersion: Filtering transactions',
      {
        chain,
        chainId,
        version,
        chainTransactions: chainTransactions.length,
        localTransactionsFileExists: fs.existsSync(LOCAL_TRANSACTIONS_PATH),
      },
    )
  }

  if (chainTransactions.length === 0) {
    if (shouldSampleDebug()) {
      getLogger().debug(
        'localDataService.getLocalTransactionsByChainAndVersion: No transactions found for chain',
        {
          chain,
          chainId,
          version,
          localTransactionsFileExists: fs.existsSync(LOCAL_TRANSACTIONS_PATH),
        },
      )
    }
    const empty: LocalTransactionDataSource[] = []
    transactionsByChainVersionCache.set(cacheKey, { data: empty, timestamp: now })
    return empty
  }

  const filtered = chainTransactions.filter((tx: LocalTransactionDataSource) => {
    const txVersion = normalizeLocalTransactionProtocolVersion(tx)
    const matches = txVersion === version

    // Log version mismatches for first few transactions to help debug
    if (!matches && chainTransactions.length <= 10) {
      getLogger().debug(
        'localDataService.getLocalTransactionsByChainAndVersion: Transaction version mismatch',
        {
          chain,
          chainId,
          version,
          txVersion,
          expectedVersion: version,
          txType: tx.type,
          txProtocol: tx.protocol,
          txProtocolVersion: tx.protocolVersion,
          txId: tx.id || tx.hash,
        },
      )
    }

    return matches
  })

  // Always log the result
  if (shouldSampleDebug()) {
    getLogger().debug(
      'localDataService.getLocalTransactionsByChainAndVersion: Filtered transactions result',
      {
        chain,
        chainId,
        version,
        chainTransactions: chainTransactions.length,
        filteredCount: filtered.length,
        success: filtered.length > 0,
      },
    )
  }

  transactionsByChainVersionCache.set(cacheKey, { data: filtered, timestamp: now })
  return filtered
}

/** 从 token 对象提取 feeData（支持 token.feeData 与 token.project.tokens[0].feeData） */
function extractFeeDataFromToken(token: LocalTokenDataSource): FeeData | null {
  const fd =
    token.feeData ?? (token.project?.tokens?.[0] as { feeData?: FeeData } | undefined)?.feeData
  if (!fd) {
    return null
  }
  const feeData: FeeData = {
    sellFeeBps: fd.sellFeeBps ?? null,
    buyFeeBps: fd.buyFeeBps ?? null,
    feeTakenOnTransfer: fd.feeTakenOnTransfer ?? null,
    externalTransferFailed: fd.externalTransferFailed ?? null,
    sellReverted: fd.sellReverted ?? null,
    __typename: fd.__typename || GraphQLTypename.FeeData,
  }
  const hasMeaningful =
    (feeData.sellFeeBps != null && feeData.sellFeeBps !== '') ||
    (feeData.buyFeeBps != null && feeData.buyFeeBps !== '') ||
    feeData.feeTakenOnTransfer != null ||
    feeData.externalTransferFailed != null ||
    feeData.sellReverted != null
  return hasMeaningful ? feeData : null
}

/**
 * Get FeeData by chain and token address from localFeeData.json or unifiedDataSource.json
 * FeeData structure: { chain, address, sellFeeBps, buyFeeBps, feeTakenOnTransfer, externalTransferFailed, sellReverted }
 *
 * 查找顺序：1) unifiedDataSource.tokens 精确 (chainId,address) 2) 同数据源按 address 回退 3) unifiedDataSource.feeData 4) localFeeData.json
 * Solana 原生：同时尝试 Base58 (So11...) 和 DEFAULT_NATIVE_ADDRESS，兼容历史数据
 */
export function getLocalFeeData(chain: Chain, tokenAddress: string): FeeData | null {
  if (typeof tokenAddress !== 'string' || tokenAddress.trim() === '') {
    return null
  }
  const chainId = getChainId(chain)
  const e2eFixture = getE2eTokenFeeFixture(chainId, tokenAddress)
  if (e2eFixture) {
    return e2eFixture
  }
  const lowerAddress = tokenAddress.toLowerCase()
  // ✅ 仅按实际请求 address 查，不注入 getNativeAddress 等变体
  const addressesToTry: string[] = [lowerAddress]

  const unifiedData = getUnifiedDataSource()
  if (unifiedData?.tokens && unifiedData.tokens.length > 0) {
    // 1) 精确匹配 chainId + address（含 Solana 原生地址变体）
    let token = unifiedData.tokens.find((t) => {
      let tokenChainId: number | null = null
      if (t.chainId) {
        tokenChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId), 10)
      } else if (t.chain) {
        tokenChainId = getChainIdNumber(t.chain as Chain)
      }
      const tAddr = t.address?.toLowerCase()
      return tokenChainId === chainId && addressesToTry.includes(tAddr ?? '')
    })

    if (!token) {
      // 2) 按 address 回退（处理链信息错误，如请求 ETHEREUM 但数据在 ARBITRUM）
      token = unifiedData.tokens.find((t) => {
        const tAddr = t.address?.toLowerCase()
        return addressesToTry.includes(tAddr ?? '')
      })
    }

    const feeData = token ? extractFeeDataFromToken(token) : null
    if (feeData) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `localDataService.getLocalFeeData: Found FeeData in unifiedDataSource.json tokens: ${chain}:${tokenAddress}`,
        )
      }
      return feeData
    }

    // 3) 检查独立的 feeData 数组（含 Solana 原生地址变体）
    if (unifiedData.feeData && unifiedData.feeData.length > 0) {
      let feeDataFromUnified = findFeeDataInListWithVariants(
        unifiedData.feeData,
        chain,
        chainId,
        addressesToTry,
      )
      if (!feeDataFromUnified) {
        feeDataFromUnified = findFeeDataInListByAddressVariants(unifiedData.feeData, addressesToTry)
      }
      if (feeDataFromUnified) {
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug(
            `localDataService.getLocalFeeData: Found FeeData in unifiedDataSource.json feeData array: ${chain}:${tokenAddress}`,
          )
        }
        return feeDataFromUnified
      }
    }
  }

  // ✅ 优先级 2: 从 localFeeData.json 中查找

  const entry = readJsonFile<LocalFeeDataSource[]>(
    LOCAL_FEEDATA_PATH,
    feeDataCache,
    chain,
    tokenAddress,
  )
  if (!entry || !entry.data) {
    return null
  }

  feeDataCache = entry
  const feeDataList = Array.isArray(entry.data) ? entry.data : []

  if (feeDataList.length === 0) {
    return null
  }

  let feeDataFromLocal = findFeeDataInListWithVariants(feeDataList, chain, chainId, addressesToTry)
  if (!feeDataFromLocal) {
    feeDataFromLocal = findFeeDataInListByAddressVariants(feeDataList, addressesToTry)
  }
  if (feeDataFromLocal) {
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalFeeData: Found FeeData in localFeeData.json: ${chain}:${tokenAddress}`,
      )
    }
    return feeDataFromLocal
  }

  return null
}

function extractProtectionInfoFromToken(token: LocalTokenDataSource): ProtectionInfo | null {
  const pi = token.protectionInfo
  if (!pi || pi.result == null) {
    return null
  }
  return pi
}

function extractProtectionInfoFromFeeEntry(entry: LocalFeeDataSource): ProtectionInfo | null {
  const pi = entry.protectionInfo
  if (!pi || pi.result == null) {
    return null
  }
  return pi
}

/**
 * Get ProtectionInfo by chain and token address from unified tokens, unified feeData[], or localFeeData.json.
 * Populated by enrich:local-fee-data-blockaid / consolidate (Blockaid scan → local JSON).
 */
export function getLocalProtectionInfo(chain: Chain, tokenAddress: string): ProtectionInfo | null {
  if (typeof tokenAddress !== 'string' || tokenAddress.trim() === '') {
    return null
  }
  const chainId = getChainId(chain)
  const lowerAddress = tokenAddress.toLowerCase()
  const addressesToTry: string[] = [lowerAddress]

  const unifiedData = getUnifiedDataSource()
  if (unifiedData?.tokens && unifiedData.tokens.length > 0) {
    let token = unifiedData.tokens.find((t) => {
      let tokenChainId: number | null = null
      if (t.chainId) {
        tokenChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId), 10)
      } else if (t.chain) {
        tokenChainId = getChainIdNumber(t.chain as Chain)
      }
      const tAddr = t.address?.toLowerCase()
      return tokenChainId === chainId && addressesToTry.includes(tAddr ?? '')
    })
    if (!token) {
      token = unifiedData.tokens.find((t) => {
        const tAddr = t.address?.toLowerCase()
        return addressesToTry.includes(tAddr ?? '')
      })
    }
    const fromToken = token ? extractProtectionInfoFromToken(token) : null
    if (fromToken) {
      return fromToken
    }

    if (unifiedData.feeData && unifiedData.feeData.length > 0) {
      let feeEntry = findFeeDataInListWithVariants(
        unifiedData.feeData,
        chain,
        chainId,
        addressesToTry,
      )
      if (!feeEntry) {
        feeEntry = findFeeDataInListByAddressVariants(unifiedData.feeData, addressesToTry)
      }
      const fromFee = feeEntry ? extractProtectionInfoFromFeeEntry(feeEntry) : null
      if (fromFee) {
        return fromFee
      }
    }
  }

  const entry = readJsonFile<LocalFeeDataSource[]>(
    LOCAL_FEEDATA_PATH,
    feeDataCache,
    chain,
    tokenAddress,
  )
  if (!entry?.data) {
    return null
  }
  const feeDataList = Array.isArray(entry.data) ? entry.data : []
  let feeEntry = findFeeDataInListWithVariants(feeDataList, chain, chainId, addressesToTry)
  if (!feeEntry) {
    feeEntry = findFeeDataInListByAddressVariants(feeDataList, addressesToTry)
  }
  return feeEntry ? extractProtectionInfoFromFeeEntry(feeEntry) : null
}

/**
 * Helper function to find FeeData in a list
 */
function findFeeDataInList(
  feeDataList: LocalFeeDataSource[],
  chain: Chain,
  chainId: number,
  lowerAddress: string,
): LocalFeeDataSource | null {
  // Try to find FeeData by chainId and address
  // Note: FeeData in localFeeData.json may have additional fields (chainId, address, chain, etc.)
  // that are not part of the FeeData interface, so we use a more flexible type for matching
  type LocalFeeDataEntry = LocalFeeDataSource & {
    chainId?: number
    chain?: Chain | string
    address?: string
    tokenAddress?: string
    id?: string
    tokenId?: string
  }

  /**
   * Helper function to safely get chainId from fee data entry
   */
  function getFeeDataChainId(fd: LocalFeeDataEntry): number | null {
    if (fd.chainId) {
      return fd.chainId
    }
    if (fd.chain) {
      try {
        const chainValue = typeof fd.chain === 'string' ? fd.chain : String(fd.chain)
        const chainEnum = chainValue as Chain
        const chainIdFromChain = getChainId(chainEnum)
        if (isValidChainId(chainIdFromChain, chainEnum)) {
          return Number(chainIdFromChain)
        }
      } catch (error) {
        // 如果转换失败，返回 null
        // If conversion fails, return null
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug(
            'localDataService.getFeeDataChainId: Failed to get chainId from chain',
            {
              chain: fd.chain,
              error: error instanceof Error ? error.message : String(error),
            },
          )
        }
      }
      return null
    }
    return null
  }

  const feeData = feeDataList.find((fd: LocalFeeDataEntry) => {
    const fdChainId = getFeeDataChainId(fd)
    const fdAddress = fd.address?.toLowerCase() || fd.tokenAddress?.toLowerCase()
    const fdId = fd.id || fd.tokenId

    // Match by chainId and address
    if (fdChainId === chainId && fdAddress === lowerAddress) {
      return true
    }

    // Match by tokenId format: "chainId:address"
    if (fdId && typeof fdId === 'string') {
      const [idChainId, idAddress] = fdId.split(':')
      if (idChainId && idAddress) {
        const parsedChainId = parseInt(idChainId, 10)
        if (parsedChainId === chainId && idAddress.toLowerCase() === lowerAddress) {
          return true
        }
      }
    }

    // Match by chain enum and address
    if (fd.chain === chain && fdAddress === lowerAddress) {
      return true
    }

    return false
  })

  return feeData || null
}

/** 按多个 address 变体查找 FeeData（支持 Solana 原生 Base58 与 DEFAULT_NATIVE_ADDRESS 兼容） */
function findFeeDataInListWithVariants(
  feeDataList: LocalFeeDataSource[],
  chain: Chain,
  chainId: number,
  addressesToTry: string[],
): LocalFeeDataSource | null {
  for (const lowerAddress of addressesToTry) {
    const found = findFeeDataInList(feeDataList, chain, chainId, lowerAddress)
    if (found) {
      return found
    }
  }
  return null
}

function findFeeDataInListByAddressVariants(
  feeDataList: LocalFeeDataSource[],
  addressesToTry: string[],
): LocalFeeDataSource | null {
  type LocalFeeDataEntry = LocalFeeDataSource & {
    address?: string
    tokenAddress?: string
    id?: string
  }
  const fd = feeDataList.find((f: LocalFeeDataEntry) => {
    const addr = f.address?.toLowerCase() || f.tokenAddress?.toLowerCase()
    if (addr && addressesToTry.includes(addr)) {
      return true
    }
    const id = f.id
    if (id && typeof id === 'string') {
      const parts = id.split(':')
      const idAddr = parts.length >= 2 ? parts[1]?.toLowerCase() : undefined
      if (idAddr && addressesToTry.includes(idAddr)) {
        return true
      }
    }
    return false
  })
  return fd || null
}

/**
 * Get all FeeData from localFeeData.json
 */
export function getLocalFeeDataList(): LocalFeeDataSource[] {
  const entry = readJsonFile<LocalFeeDataSource[]>(
    LOCAL_FEEDATA_PATH,
    feeDataCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (entry) {
    feeDataCache = entry
    return Array.isArray(entry.data) ? entry.data : []
  }
  return []
}

/**
 * Check if local data files are available
 */
export function isLocalDataAvailable(): boolean {
  return (
    fs.existsSync(LOCAL_TOKENS_PATH) ||
    fs.existsSync(getResolvedTokenListPathForMerge()) ||
    fs.existsSync(LOCAL_POOLS_PATH) ||
    fs.existsSync(LOCAL_TRANSACTIONS_PATH) ||
    fs.existsSync(LOCAL_FEEDATA_PATH)
  )
}

/**
 * Get all NFTs from localNfts.json
 */
/**
 * Type guard to check if data is wrapped NFT structure { data: NFTAssetDataSource[] }
 */
function isWrappedNftData(data: unknown): data is { data: NFTAssetDataSourceStructure[] } {
  return (
    typeof data === 'object' &&
    data !== null &&
    'data' in data &&
    Array.isArray((data as { data: unknown }).data)
  )
}

/**
 * Type guard to check if data is array of NFTAssetDataSource
 */
function isNftAssetDataSourceArray(data: unknown): data is NFTAssetDataSourceStructure[] {
  return Array.isArray(data) && data.length > 0 && typeof data[0] === 'object'
}

export function getLocalNfts(): NFTAssetDataSourceStructure[] {
  const entry = readJsonFile<
    { data: NFTAssetDataSourceStructure[] } | NFTAssetDataSourceStructure[]
  >(LOCAL_NFTS_PATH, nftsCache, ChainEnum.Ethereum, NATIVE_ADDRESS_FOR_TRADING_API)
  if (!entry?.data) {
    return []
  }

  nftsCache = entry

  // entry.data can be either { data: NFTAssetDataSource[] } or NFTAssetDataSource[]
  if (isWrappedNftData(entry.data)) {
    const wrappedData = entry.data.data
    if (isNftAssetDataSourceArray(wrappedData)) {
      return wrappedData
    }
  }

  if (isNftAssetDataSourceArray(entry.data)) {
    return entry.data
  }

  return []
}

/**
 * Get NFTs by chain from localNfts.json
 */
export function getLocalNftsByChain(chain: Chain): NFTAssetDataSourceStructure[] {
  const nfts = getLocalNfts()
  if (nfts.length === 0) {
    return []
  }

  const chainId = getChainId(chain)

  return nfts.filter((nft) => {
    return nft.chain === chain || nft.chainId === chainId
  })
}

/**
 * Get NFT collections by chain from localNfts.json
 * Returns unique collections based on collection.id
 * Aggregates floorPrice (min across NFTs) and floorPricePercentChange from collection
 */
export function getLocalNftCollections(chain: Chain): NFTCollectionDataSourceStructure[] {
  const nfts = getLocalNftsByChain(chain)
  if (nfts.length === 0) {
    return []
  }

  // Group NFTs by collection ID and aggregate floorPrice, floorPricePercentChange
  const collectionsMap = new Map<
    string,
    NFTCollectionDataSourceStructure & { _minFloorPrice?: number; _floorPriceCurrency?: string }
  >()

  for (const nft of nfts) {
    if (nft.collection && nft.collection.id) {
      const collectionId = nft.collection.id
      const existing = collectionsMap.get(collectionId)

      // Aggregate floorPrice: use min of NFT floor prices (each NFT's floorPrice is the collection floor at snapshot)
      const nftFloorValue = (nft as { floorPrice?: { value?: number; currency?: string } })
        .floorPrice?.value
      const nftFloorCurrency = (nft as { floorPrice?: { value?: number; currency?: string } })
        .floorPrice?.currency

      if (!existing) {
        const base = { ...nft.collection } as NFTCollectionDataSourceStructure & {
          _minFloorPrice?: number
          _floorPriceCurrency?: string
        }
        // Ensure address is set for nftService lookup (from nftContracts or id when id is contract address)
        if (!base.address) {
          base.address =
            (nft.collection as { nftContracts?: Array<{ address?: string }> }).nftContracts?.[0]
              ?.address ||
            (typeof base.id === 'string' && base.id.startsWith('0x') ? base.id : undefined)
        }
        if (
          nftFloorValue != null &&
          typeof nftFloorValue === 'number' &&
          !isNaN(nftFloorValue) &&
          nftFloorValue > 0
        ) {
          base.floorPrice = { value: nftFloorValue, currency: nftFloorCurrency || 'ETH' }
        }
        collectionsMap.set(collectionId, base)
      } else {
        if (
          nftFloorValue != null &&
          typeof nftFloorValue === 'number' &&
          !isNaN(nftFloorValue) &&
          nftFloorValue > 0
        ) {
          const currentMin = existing.floorPrice?.value ?? Infinity
          if (nftFloorValue < currentMin) {
            existing.floorPrice = {
              value: nftFloorValue,
              currency: nftFloorCurrency || existing.floorPrice?.currency || 'ETH',
            }
          }
        }
        // Merge floorPricePercentChange if present in this NFT's collection
        if (nft.collection.floorPricePercentChange && !existing.floorPricePercentChange) {
          existing.floorPricePercentChange = nft.collection.floorPricePercentChange
        }
      }
    }
  }

  return Array.from(collectionsMap.values())
}

/**
 * Get NFT collection by ID from localNfts.json
 * Matches by collection.id or collection.address (for robust lookup)
 */
export function getLocalNftCollection(
  chain: Chain,
  collectionId: string,
): NFTCollectionDataSourceStructure | null {
  if (typeof collectionId !== 'string' || collectionId.trim() === '') {
    return null
  }
  const collections = getLocalNftCollections(chain)
  const lowerCollectionId = collectionId.toLowerCase()

  const collection = collections.find((c: NFTCollectionDataSourceStructure) => {
    const cId = c.id?.toLowerCase()
    const cAddr = c.address?.toLowerCase()
    return cId === lowerCollectionId || cAddr === lowerCollectionId
  })

  if (collection) {
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalNftCollection: Found NFT collection in local data: ${chain}:${collectionId}`,
      )
    }
  }

  return collection || null
}

/**
 * Get historical TVL data for a token from historicalTVL.json
 */
export function getLocalHistoricalTVL(
  chain: Chain,
  tokenAddress: string,
): Array<HistoricalTVLDataPointStructure> | null {
  if (typeof tokenAddress !== 'string' || tokenAddress.trim() === '') {
    return null
  }
  const entry = readJsonFile<Record<string, Record<string, HistoricalTVLDataPointStructure[]>>>(
    HISTORICAL_TVL_PATH,
    historicalTVLCache,
    chain,
    tokenAddress,
  )
  if (!entry || !entry.data) {
    return null
  }

  historicalTVLCache = entry
  const historicalTVLData = entry.data

  if (!historicalTVLData || typeof historicalTVLData !== 'object') {
    return null
  }

  const chainIdNumber = getChainId(chain)
  if (!chainIdNumber) {
    return null
  }
  const lowerAddress = tokenAddress ? tokenAddress.toLowerCase() : ''

  // Try to find historical TVL data by chainId and address
  // historicalTVL.json 结构: chainId -> { tokenAddress -> HistoricalTVLDataPoint[] }
  const chainIdStr = chainIdNumber.toString()
  const chainData = historicalTVLData[chainIdStr]
  if (!chainData || typeof chainData !== 'object' || Array.isArray(chainData)) {
    return null
  }

  // ✅ 直接按 (chain, tokenAddress) 匹配，无变体、无优先级
  const historicalData = (
    chainData as Record<string, HistoricalTVLDataPointStructure[] | undefined>
  )[lowerAddress]
  if (historicalData && Array.isArray(historicalData) && historicalData.length > 0) {
    const sortedData = [...historicalData].sort((a, b) => a.timestamp - b.timestamp)
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalHistoricalTVL: Found ${sortedData.length} historical TVL data points for ${chain}:${tokenAddress}`,
      )
    }
    return sortedData
  }

  return null
}

/**
 * Clear all caches (full wipe, for testing or forced refresh)
 *
 * 本函数为全量清空，会清空 unifiedDataSource、tokens、tokenlist、stablecoins、pools、
 * historicalXXX 等所有缓存，包括 getLocalTokens 的 merged 结果（cachedLocalTokens、projectIdToTokensIndex）。
 * ⚠️ 不应用于定时任务：缓存会按 TTL 自然失效，readJsonFile 在下次请求时自动重载，无需定期清理。
 *
 * 适用场景（事件驱动）：测试重置、JSON 文件更新后强制刷新、管理端触发的全量重载。
 * 统一入口：建议通过 CacheCleanupManager.clearLocalDataCaches() 调用。
 */
export function invalidateHistoricalPriceCache(): void {
  historicalPriceCache = null
  jsonParseFailureByPath.delete(HISTORICAL_PRICE_PATH)
}

export function clearCaches(): void {
  tokensCache = null
  tokenlistCache = null
  stablecoinsCache = null
  poolsCache = null
  transactionsCache = null
  feeDataCache = null
  nftsCache = null
  historicalTVLCache = null
  invalidateHistoricalPriceCache()
  jsonParseFailureByPath.clear()
  historicalVolumeCache = null
  historicalPoolVolumeCache = null
  historicalPoolPriceCache = null
  historicalProtocolStatsCache = null
  unifiedDataSourceCache = null
  unifiedDataSourceMetadataCache = null
  versionInfoCache = null
  resolvedUnifiedDataSourcePath = null
  transactionsByChainVersionCache.clear()
  transactionsByChainCache.clear()
  poolsByChainIdIndex = null
  normalizedLocalPoolsCache = null
  poolsByTokenPairIndex = null
  poolsByTokenPairAndVersionIndex = null
  poolByLookupKeyIndex = null
  poolByLookupKeyAndVersionIndex = null
  localTransactionsMergedCache = null
  clearLocalTokensCache()
  clearListCache()
  poolIdToAddressMapCacheByChainId.clear()
  void import('../../services/quoteService.multihop.js').then(({ clearLocalGraphPoolCache }) =>
    clearLocalGraphPoolCache(),
  )
  getLogger().debug('localDataService.clearCaches: All caches cleared')
}

/**
 * Get historical price data from historicalPrice.json or unifiedDataSource.historical.price
 * Format: { "chainId": { "tokenAddress": [{ "timestamp": number, "price": number }] } }
 * Priority: 1) historicalPrice.json 2) unifiedDataSource.historical.price
 * 透传实际请求参数：前端传什么就用什么查，不转换
 */
/** 仅 chain 时只传 chain（不传 tokenAddress）；有 tokenAddress 时传 (chain, tokenAddress) */
export function getLocalHistoricalPrice(
  chain: Chain,
  tokenAddress?: Maybe<string>,
): Array<HistoricalPriceDataPointStructure> | null {
  if (tokenAddress != null && typeof tokenAddress !== 'string') {
    return null
  }
  if (typeof tokenAddress !== 'string' || tokenAddress.trim() === '') {
    return null
  }
  const chainIdNumber = getChainId(chain)
  if (!chainIdNumber) {
    return null
  }
  const primaryKey =
    chain === ChainEnum.Solana ? tokenAddress.trim() : tokenAddress.trim().toLowerCase()
  const chainIdStr = chainIdNumber.toString()

  function buildHistoricalPriceLookupKeys(): string[] {
    const keys = new Set<string>([primaryKey])
    if (chain !== ChainEnum.Solana) {
      const wrapped = getWrappedNativeAddressByChain(chain)?.toLowerCase()
      const nativeVariants = AddressValidator.getNativeVariants(chain)
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.toLowerCase())
      const isNativeOrWrapped =
        (wrapped != null && primaryKey === wrapped) || nativeVariants.includes(primaryKey)
      if (isNativeOrWrapped) {
        if (wrapped) {
          keys.add(wrapped)
        }
        for (const variant of nativeVariants) {
          keys.add(variant)
        }
      }
    }
    return [...keys]
  }

  const lookupKeys = buildHistoricalPriceLookupKeys()

  function isHistoricalPriceDataPointArray(
    data: unknown,
  ): data is Array<HistoricalPriceDataPointStructure> {
    return (
      Array.isArray(data) &&
      data.length > 0 &&
      typeof data[0] === 'object' &&
      data[0] !== null &&
      'timestamp' in data[0]
    )
  }

  function findInChainData(
    chainData: Record<string, unknown> | null | undefined,
  ): Array<HistoricalPriceDataPointStructure> | null {
    if (!chainData || typeof chainData !== 'object' || Array.isArray(chainData)) {
      return null
    }
    for (const key of lookupKeys) {
      const historicalData = (chainData as Record<string, unknown>)[key]
      if (historicalData && isHistoricalPriceDataPointArray(historicalData)) {
        return [...historicalData].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))
      }
    }
    return null
  }

  // 1) Try historicalPrice.json（primary key + wrapped/native aliases）
  const entry = readJsonFile<
    Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>>
  >(HISTORICAL_PRICE_PATH, historicalPriceCache, chain, primaryKey)
  if (entry?.data && typeof entry.data === 'object' && !Array.isArray(entry.data)) {
    historicalPriceCache = entry
    const chainData = entry.data[chainIdStr]
    const found = findInChainData(chainData as Record<string, unknown>)
    if (found) {
      if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `localDataService.getLocalHistoricalPrice: Found ${found.length} historical price data points for ${chain}:${tokenAddress} (from historicalPrice.json)`,
        )
      }
      return found
    }
  }

  // 2) Fallback: try unifiedDataSource.historical?.price
  const unifiedData = getUnifiedDataSource()
  const unifiedPriceData = unifiedData?.historical?.price
  if (
    unifiedPriceData &&
    typeof unifiedPriceData === 'object' &&
    !Array.isArray(unifiedPriceData)
  ) {
    const unifiedChainData = unifiedPriceData[chainIdStr]
    const found = findInChainData(unifiedChainData as Record<string, unknown>)
    if (found) {
      if (process.env.NODE_ENV === 'development' || process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `localDataService.getLocalHistoricalPrice: Found ${found.length} historical price data points for ${chain}:${tokenAddress} (from unifiedDataSource.historical.price)`,
        )
      }
      return found
    }
  }

  return null
}

/**
 * Get historical volume data for a token from historicalVolume.json
 * Format: { "chainId": { "tokenAddress": [{ "timestamp": number, "value": number, "currency"?: string }] } }
 *
 * @param {Chain} chain - Chain identifier
 * @param {string} tokenAddress - Token address
 * @returns {Array<HistoricalVolumeDataPointStructure> | null} Historical volume data points or null if not found
 * @example
 * ```typescript
 * const volumeData = getLocalHistoricalVolume('ETHEREUM', '0x...')
 * if (volumeData) {
 *   console.log(`Found ${volumeData.length} volume data points`)
 * }
 * ```
 */
export function getLocalHistoricalVolume(
  chain: Chain,
  tokenAddress: Maybe<string>,
): Array<HistoricalVolumeDataPointStructure> | null {
  if (tokenAddress != null && typeof tokenAddress !== 'string') {
    return null
  }
  const addressForLookup =
    tokenAddress != null && typeof tokenAddress === 'string' ? tokenAddress.toLowerCase() : ''
  const entry = readJsonFile<
    Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>
  >(HISTORICAL_VOLUME_PATH, historicalVolumeCache, chain, addressForLookup)
  if (!entry || !entry.data) {
    return null
  }

  historicalVolumeCache = entry
  const historicalVolumeData = entry.data

  if (!historicalVolumeData || typeof historicalVolumeData !== 'object') {
    return null
  }

  const chainIdNumber = getChainId(chain)
  if (!chainIdNumber) {
    return null
  }

  // Try to find historical volume data by chainId and address
  // Support both string and number keys
  const chainIdStr = chainIdNumber.toString()
  const chainData = historicalVolumeData[chainIdStr] || historicalVolumeData[chainIdNumber]
  if (!chainData || typeof chainData !== 'object') {
    return null
  }

  // ✅ 直接按 (chain, tokenAddress) 匹配，无变体、无优先级
  /**
   * Type guard to check if data is array of HistoricalVolumeDataPoint
   */
  function isHistoricalVolumeDataPointArray(
    data: unknown,
  ): data is Array<HistoricalVolumeDataPointStructure> {
    return (
      Array.isArray(data) &&
      data.length > 0 &&
      typeof data[0] === 'object' &&
      data[0] !== null &&
      'timestamp' in data[0] &&
      'value' in data[0]
    )
  }

  const historicalData = chainData?.[addressForLookup]
  if (historicalData && isHistoricalVolumeDataPointArray(historicalData)) {
    const sortedData = [...historicalData].sort((a, b) => a.timestamp - b.timestamp)
    if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `localDataService.getLocalHistoricalVolume: Found ${sortedData.length} historical volume data points for ${chain}:${tokenAddress}`,
      )
    }
    return sortedData
  }

  return null
}

/**
 * Get historical volume time series for a pool from historicalPoolVolume.json
 * Format: { "chainId": { "poolAddress": [{ "timestamp": number, "value": number }] } }
 */
export function getLocalPoolHistoricalVolume(
  chain: Chain,
  poolAddress: Maybe<string>,
): Array<HistoricalVolumeDataPointStructure> | null {
  if (poolAddress != null && typeof poolAddress !== 'string') {
    return null
  }
  const addressForLookup = poolAddress != null ? poolAddress.toLowerCase() : ''
  const entry = readJsonFile<
    Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>
  >(HISTORICAL_POOL_VOLUME_PATH, historicalPoolVolumeCache, chain, addressForLookup)
  if (!entry?.data) {
    return null
  }

  historicalPoolVolumeCache = entry
  const historicalPoolVolumeData = entry.data

  const chainIdNumber = getChainId(chain)
  if (!chainIdNumber) {
    return null
  }

  const chainIdStr = chainIdNumber.toString()
  const chainData = historicalPoolVolumeData[chainIdStr] || historicalPoolVolumeData[chainIdNumber]
  if (!chainData || typeof chainData !== 'object') {
    return null
  }

  const historicalData = chainData[addressForLookup]
  if (!Array.isArray(historicalData) || historicalData.length === 0) {
    return null
  }

  const sorted = [...historicalData]
    .filter(
      (p) =>
        p &&
        typeof p === 'object' &&
        'timestamp' in p &&
        'value' in p &&
        Number.isFinite(Number(p.timestamp)) &&
        Number.isFinite(Number(p.value)),
    )
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp))

  return sorted.length > 0 ? sorted : null
}

/**
 * Get historical pool price time series from historicalPoolPrice.json
 * Format: { "chainId": { "poolAddress": [{ "timestamp", "token0Price", "token1Price" }] } }
 */
export function getLocalPoolHistoricalPrice(
  chain: Chain,
  poolAddress: Maybe<string>,
): Array<HistoricalPoolPriceDataPointStructure> | null {
  if (poolAddress != null && typeof poolAddress !== 'string') {
    return null
  }
  const addressForLookup = poolAddress != null ? poolAddress.toLowerCase() : ''
  const entry = readJsonFile<
    Record<string, Record<string, Array<HistoricalPoolPriceDataPointStructure>>>
  >(HISTORICAL_POOL_PRICE_PATH, historicalPoolPriceCache, chain, addressForLookup)
  if (!entry?.data) {
    return null
  }

  historicalPoolPriceCache = entry
  const historicalPoolPriceData = entry.data

  const chainIdNumber = getChainId(chain)
  if (!chainIdNumber) {
    return null
  }

  const chainIdStr = chainIdNumber.toString()
  const chainData = historicalPoolPriceData[chainIdStr] || historicalPoolPriceData[chainIdNumber]
  if (!chainData || typeof chainData !== 'object') {
    return null
  }

  const historicalData = chainData[addressForLookup]
  if (!Array.isArray(historicalData) || historicalData.length === 0) {
    return null
  }

  const sorted = [...historicalData]
    .filter(
      (p) =>
        p &&
        typeof p === 'object' &&
        'timestamp' in p &&
        'token0Price' in p &&
        'token1Price' in p &&
        Number.isFinite(Number(p.timestamp)) &&
        Number.isFinite(Number(p.token0Price)) &&
        Number.isFinite(Number(p.token1Price)),
    )
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp))

  return sorted.length > 0 ? sorted : null
}

/**
 * Get historical protocol statistics data from historicalProtocolStats.json
 * Format: { [chainId]: Array<{ timestamp: number; tvl: { v2: number; v3: number; v4: number }; volume: { v2: number; v3: number; v4: number }; currency: string }> }
 * 实际文件格式是单层数组，不是嵌套数组
 */
export function getHistoricalProtocolStats(): Record<
  string,
  Array<HistoricalProtocolStatsDataPointStructure>
> | null {
  const entry = readJsonFile<Record<string, Array<HistoricalProtocolStatsDataPointStructure>>>(
    HISTORICAL_PROTOCOL_STATS_PATH,
    historicalProtocolStatsCache,
    ChainEnum.Ethereum,
    NATIVE_ADDRESS_FOR_TRADING_API,
  )
  if (!entry || !entry.data) {
    return null
  }

  historicalProtocolStatsCache = entry
  const historicalProtocolStatsData = entry.data

  // 验证数据结构：应该是 Record<string, Array<HistoricalProtocolStatsDataPoint>>
  if (
    !historicalProtocolStatsData ||
    typeof historicalProtocolStatsData !== 'object' ||
    Array.isArray(historicalProtocolStatsData)
  ) {
    return null
  }

  // 验证至少有一个有效的 chainId 数据
  const hasValidData = Object.values(historicalProtocolStatsData).some(
    (chainData) =>
      Array.isArray(chainData) &&
      chainData.length > 0 &&
      typeof chainData[0] === 'object' &&
      chainData[0] !== null &&
      'timestamp' in chainData[0],
  )

  if (!hasValidData) {
    return null
  }

  return historicalProtocolStatsData
}

/**
 * Get historical protocol statistics data for a specific chain
 * @param chainId - Chain ID (number or string)
 * @returns Array of historical protocol stats points for the chain
 * 实际文件格式是单层数组，直接返回 chainData
 */
export function getHistoricalProtocolStatsByChain(
  chain: Chain,
): Array<HistoricalProtocolStatsDataPointStructure> | null {
  const allStats = getHistoricalProtocolStats()
  if (!allStats || typeof allStats !== 'object' || Array.isArray(allStats)) {
    return null
  }

  // Try both string and number keys
  const chainIdStr = getChainIdNumber(chain)
  if (chainIdStr === null) {
    return null
  }
  const chainData = allStats[chainIdStr.toString()]

  // 验证 chainData 是有效的数组
  if (!chainData || !Array.isArray(chainData) || chainData.length === 0) {
    return null
  }

  // 验证数组中的元素是有效的 HistoricalProtocolStatsDataPoint
  return chainData.length > 0
    ? (chainData as Array<HistoricalProtocolStatsDataPointStructure>)
    : null
}

/**
 * Get all portfolios from unifiedDataSource.json
 */
/**
 * Type guard to check if data is array of LocalPortfolioDataSource
 */
function isLocalPortfolioDataSourceArray(data: unknown): data is Array<LocalPortfolioDataSource> {
  return (
    Array.isArray(data) &&
    data.length > 0 &&
    typeof data[0] === 'object' &&
    data[0] !== null &&
    'ownerAddress' in data[0]
  )
}

export function getLocalPortfolios(): Array<LocalPortfolioDataSource> {
  const unifiedData = getUnifiedDataSource()
  if (unifiedData?.portfolios && isLocalPortfolioDataSourceArray(unifiedData.portfolios)) {
    return unifiedData.portfolios
  }
  return []
}

/**
 * Get portfolio by owner address
 * @param ownerAddress - Owner address
 * @param chain - Optional chain filter
 */
export function getLocalPortfolio(
  ownerAddress: string,
  chain?: Chain,
): LocalPortfolioDataSource | null {
  if (typeof ownerAddress !== 'string' || ownerAddress.trim() === '') {
    return null
  }
  const portfolios = getLocalPortfolios()
  const lowerOwnerAddress = ownerAddress.toLowerCase()

  for (const portfolio of portfolios) {
    if (
      portfolio &&
      typeof portfolio === 'object' &&
      typeof portfolio.ownerAddress === 'string' &&
      portfolio.ownerAddress.toLowerCase() === lowerOwnerAddress
    ) {
      // If chain is specified, check if it matches
      if (chain && portfolio.chain) {
        const portfolioChainStr =
          typeof portfolio.chain === 'string' ? portfolio.chain : String(portfolio.chain)
        const chainStr = typeof chain === 'string' ? chain : String(chain)
        if (portfolioChainStr.toUpperCase() !== chainStr.toUpperCase()) {
          continue
        }
      }
      return portfolio
    }
  }

  return null
}

/**
 * Get portfolios by owner addresses
 * @param ownerAddresses - Array of owner addresses
 * @param chains - Optional chain filter
 */
export function getLocalPortfoliosByOwnerAddresses(
  ownerAddresses: string[],
  chains?: Chain[],
): Array<LocalPortfolioDataSource> {
  if (!Array.isArray(ownerAddresses) || ownerAddresses.length === 0) {
    return []
  }
  const portfolios = getLocalPortfolios()
  const lowerOwnerAddresses = ownerAddresses
    .filter((addr): addr is string => typeof addr === 'string' && addr.trim() !== '')
    .map((addr) => addr.toLowerCase())
  if (lowerOwnerAddresses.length === 0) {
    return []
  }
  const chainSet = chains ? new Set(chains.map((c) => String(c).toUpperCase())) : null

  return portfolios.filter((portfolio) => {
    const portfolioOwnerAddress = portfolio.ownerAddress?.toLowerCase()
    if (!portfolioOwnerAddress || !lowerOwnerAddresses.includes(portfolioOwnerAddress)) {
      return false
    }
    // If chains filter is specified, check if portfolio chain matches
    if (chainSet && portfolio.chain) {
      const portfolioChainStr =
        typeof portfolio.chain === 'string' ? portfolio.chain : String(portfolio.chain)
      if (!chainSet.has(portfolioChainStr.toUpperCase())) {
        return false
      }
    }
    return true
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Meta/OG 数据（对应 backend/routes/functions/types.ts TokenData / PoolData）
// 供 metaWebDataService（OG/meta）、分享图生成等使用，优先本地数据，避免 GraphQL 冷读
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 从本地数据获取 Token 元数据（对应 routes/functions/types.ts TokenData）
 * 用于 meta 注入、分享图生成。
 *
 * @param chain - 链（Chain 枚举或网络名如 ETHEREUM）
 * @param address - Token 地址，原生代币可传空
 */
export function getLocalTokenDataForMeta(chain: Chain, address?: Maybe<string>): TokenData | null {
  const token = getLocalTokenForLookup(chain, address)
  if (!token) {
    return null
  }
  const symbol = token.symbol ?? 'UNK'
  return { symbol }
}

/**
 * 从本地数据获取 Pool 元数据（对应 routes/functions/types.ts PoolData）
 * 用于 meta 注入、分享图生成。
 *
 * @param chain - 链（Chain 枚举或网络名）
 * @param poolAddress - Pool 地址（V2/V3 为 42 字符，V4 为 poolId）
 */
export function getLocalPoolDataForMeta(chain: Chain, poolAddress: string): PoolData | null {
  const chainId = getChainId(chain)
  if (chainId == null) {
    return null
  }
  const addr = (
    typeof poolAddress === 'string' ? poolAddress : String(poolAddress ?? '')
  ).toLowerCase()
  const pool = getLocalPool(chainId, addr)
  if (!pool || !pool.token0 || !pool.token1) {
    return null
  }

  const token0Symbol = pool.token0.symbol ?? (pool.token0 as { symbol?: string }).symbol
  const token1Symbol = pool.token1.symbol ?? (pool.token1 as { symbol?: string }).symbol

  // feeTier: V3/V4 为 number (3000=0.3%)，V2 固定 0.3%
  const parsedFeeTier = typeof pool.feeTier === 'number' ? pool.feeTier : Number(pool.feeTier)
  const feeTierNum = Number.isFinite(parsedFeeTier) ? parsedFeeTier : 3000
  const feeTier = pool.protocolVersion === 'V2' ? '0.3%' : `${feeTierNum / 10_000}%`

  const protocolVersion: ProtocolVersion = (pool.protocolVersion ?? 'V3') as ProtocolVersion

  // token0Image/token1Image: 从 token.project.logoUrl 或 project.logo.url 读取（与 schema 一致），无则 undefined
  const token0Project = pool.token0 as
    | { project?: { logoUrl?: string; logo?: { url?: string } } }
    | undefined
  const token1Project = pool.token1 as
    | { project?: { logoUrl?: string; logo?: { url?: string } } }
    | undefined
  const token0Image = token0Project?.project?.logoUrl ?? token0Project?.project?.logo?.url
  const token1Image = token1Project?.project?.logoUrl ?? token1Project?.project?.logo?.url

  return {
    token0Symbol: token0Symbol ?? undefined,
    token1Symbol: token1Symbol ?? undefined,
    feeTier,
    protocolVersion,
    token0Image,
    token1Image,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// LocalDataSourceApi：完全对齐 dataSourceInterfaces.generated.ts 接口名称
// 使用 createLocalDataSourceApi() 或 bootstrapLocalDataSourceApi() 获取 API 实例
// ─────────────────────────────────────────────────────────────────────────────

/** getDataSource 支持的类型，对应 DataSourceRoot 各分支及 Meta 数据类型 */
export type DataSourceType =
  | 'token'
  | 'tokens'
  | 'pool'
  | 'pools'
  | 'portfolio'
  | 'portfolios'
  | 'nftAssets'
  | 'nftCollections'
  | 'v2Pair'
  | 'v3Pool'
  | 'v4Pool'
  | 'v3PoolsForTokenPair'
  | 'v2Transactions'
  | 'v3Transactions'
  | 'v4Transactions'

/** getDataSource may return generated Token/Pool/Portfolio roots or Rest list payloads. */
export type LocalDataSourceGetResult =
  | DataSourceRoot
  | DataSourceRoot[]
  | NonNullable<RestDataSourceGenerated['v2Transactions']>
  | Array<NonNullable<RestDataSourceGenerated['v3PoolsForTokenPair']>>
  | null

/**
 * 本地数据源 API 接口，与 dataSourceInterfaces.generated.ts 中的接口名称完全对齐。
 * 涵盖 Token / Pool / Portfolio（DataSourceRoot 前三种）及 RestDataSourceGenerated 子集。
 */
export interface LocalDataSourceApi {
  /** 获取单个 Token（对应 TokenDataSourceGenerated） */
  token: (
    chain: Chain,
    address?: Maybe<string>,
    context?: Record<string, unknown>,
  ) => TokenDataSourceGenerated | null
  /** 获取 Token 列表（对应 TokenDataSourceGenerated[]） */
  tokens: (
    chainId?: number | string,
    context?: Record<string, unknown>,
  ) => TokenDataSourceGenerated[]
  /** 获取单个 Pool（对应 PoolDataSourceGenerated），poolAddress 会自动转为小写 */
  pool: (chainId: number, poolAddress: string) => PoolDataSourceGenerated | null
  /** 获取 Pool 列表（对应 PoolDataSourceGenerated[]） */
  pools: (chainId?: number | string) => PoolDataSourceGenerated[]
  /** 获取单个 Portfolio（对应 PortfolioDataSourceGenerated） */
  portfolio: (ownerAddress: string, chain?: Chain) => PortfolioDataSourceGenerated | null
  /** 获取 Portfolio 列表（对应 PortfolioDataSourceGenerated[]） */
  portfolios: (ownerAddresses?: string[], chains?: Chain[]) => PortfolioDataSourceGenerated[]
  /** Token 元数据（对应 routes/functions/types.ts TokenData，用于 meta/分享图） */
  tokenDataForMeta: (chain: Chain, address?: Maybe<string>) => TokenData | null
  /** Pool 元数据（对应 routes/functions/types.ts PoolData，用于 meta/分享图） */
  poolDataForMeta: (chain: Chain, poolAddress: string) => PoolData | null
  /** REST: NFT Assets（对应 RestDataSourceGenerated.nftAssets） */
  nftAssets: (chain?: Chain) => RestDataSourceGenerated['nftAssets']
  /** REST: NFT Collections（对应 RestDataSourceGenerated.nftCollections） */
  nftCollections: (chain: Chain) => RestDataSourceGenerated['nftCollections']
  /** REST: V2 Pair（内部返回 LocalPoolDataSource 以包含 volumeUSD 等完整字段） */
  v2Pair: (chainId: number, poolAddress: string) => LocalPoolDataSource | null
  /** REST: V3 Pool（内部返回 LocalPoolDataSource 以包含 volumeUSD 等完整字段） */
  v3Pool: (chainId: number, poolAddress: string) => LocalPoolDataSource | null
  /** REST: V4 Pool（内部返回 LocalPoolDataSource 以包含 volumeUSD 等完整字段） */
  v4Pool: (chainId: number, poolAddress: string) => LocalPoolDataSource | null
  /**
   * REST: V3 Pools for token pair（对应 RestDataSourceGenerated.v3PoolsForTokenPair[]）
   * 返回多个 V3 池，token0/token1 会自动转为小写以匹配 pool 数据。
   */
  v3PoolsForTokenPair: (
    chainId: number,
    token0: string,
    token1: string,
  ) => Array<NonNullable<RestDataSourceGenerated['v3PoolsForTokenPair']>>
  /** REST: V2 Transactions（对应 RestDataSourceGenerated.v2Transactions） */
  v2Transactions: (chain: Chain) => RestDataSourceGenerated['v2Transactions']
  /** REST: V3 Transactions（对应 RestDataSourceGenerated.v3Transactions） */
  v3Transactions: (chain: Chain) => RestDataSourceGenerated['v3Transactions']
  /** REST: V4 Transactions（对应 RestDataSourceGenerated.v4Transactions） */
  v4Transactions: (chain: Chain) => RestDataSourceGenerated['v4Transactions']
  /**
   * 通用方法：按类型获取 DataSourceRoot 数据。
   * @param type - 数据源类型
   * @param args - 参数（随 type 变化）：
   *   - token: [chain, address?, context?]
   *   - pool/v2Pair/v3Pool/v4Pool: [chainId, poolAddress]
   *   - portfolio: [ownerAddress, chain?]
   *   - nftAssets: [chain?]
   *   - nftCollections: [chain]
   *   - v3PoolsForTokenPair: [chainId, token0, token1]
   *   - v2/v3/v4Transactions: [chain]
   * @returns DataSourceRoot | DataSourceRoot[] | null
   */
  getDataSource: (type: DataSourceType, ...args: unknown[]) => LocalDataSourceGetResult
  /** 判断本地数据是否可用 */
  isAvailable: () => boolean
  /** 预加载数据（预热缓存） */
  preload: () => ReturnType<typeof preloadUnifiedDataForStartup>
  /** 清除所有缓存 */
  clearCaches: () => void
}

/**
 * LocalTokenDataSource → TokenDataSourceGenerated (web generated DS shape).
 * Normalize address null → undefined (upstream Maybe); do not use `as unknown`.
 */
export function mapLocalTokenToTokenDataSourceGenerated(
  t: LocalTokenDataSource | null,
): TokenDataSourceGenerated | null {
  if (!t || typeof t !== 'object') {
    return null
  }
  if (!t.id || t.chain == null) {
    return null
  }
  const mapped: TokenDataSourceGenerated = {
    id: t.id,
    chain: String(t.chain),
    address: toGraphQLTokenParentAddress(t.address),
    decimals: typeof t.decimals === 'number' ? t.decimals : undefined,
    name: toGraphQLMaybeString(t.name),
    symbol: toGraphQLMaybeString(t.symbol),
    standard: t.standard != null ? String(t.standard) : undefined,
  }
  if (t.feeData && typeof t.feeData === 'object') {
    mapped.feeData = {
      buyFeeBps: t.feeData.buyFeeBps != null ? String(t.feeData.buyFeeBps) : undefined,
      sellFeeBps: t.feeData.sellFeeBps != null ? String(t.feeData.sellFeeBps) : undefined,
    }
  }
  if (t.project && typeof t.project === 'object' && t.project.id) {
    mapped.project = {
      id: t.project.id,
      name: toGraphQLMaybeString(t.project.name),
      description: toGraphQLMaybeString(t.project.description),
      homepageUrl: toGraphQLMaybeString(t.project.homepageUrl),
      twitterName: toGraphQLMaybeString(t.project.twitterName),
      isSpam: t.project.isSpam ?? undefined,
      safetyLevel: t.project.safetyLevel ?? undefined,
      spamCode: typeof t.project.spamCode === 'number' ? t.project.spamCode : undefined,
      tokens: (t.project.tokens ?? []).flatMap((ref) => {
        if (!ref?.id || ref.chain == null) {
          return []
        }
        return [
          {
            id: ref.id,
            chain: String(ref.chain),
            address: toGraphQLTokenParentAddress(ref.address),
            symbol: toGraphQLMaybeString(ref.symbol),
          },
        ]
      }),
      logo: t.project.logo?.url
        ? { id: t.project.logo.id ?? t.project.id, url: t.project.logo.url }
        : undefined,
      logoUrl: toGraphQLMaybeString(t.project.logoUrl ?? t.project.logoURI),
    }
  }
  return mapped
}

function asTokenDataSourceGenerated(
  t: LocalTokenDataSource | null,
): TokenDataSourceGenerated | null {
  return mapLocalTokenToTokenDataSourceGenerated(t)
}

function mapLocalTokensToTokenDataSourceGenerated(
  list: LocalTokenDataSource[],
): TokenDataSourceGenerated[] {
  const out: TokenDataSourceGenerated[] = []
  for (const t of list) {
    const mapped = mapLocalTokenToTokenDataSourceGenerated(t)
    if (mapped) {
      out.push(mapped)
    }
  }
  return out
}

/**
 * LocalPoolDataSource → PoolDataSourceGenerated (web generated DS shape).
 * Array local fields map to singular generated fields via first element / omit.
 */
export function mapLocalPoolToPoolDataSourceGenerated(
  p: LocalPoolDataSource | null,
): PoolDataSourceGenerated | null {
  if (!p || typeof p !== 'object' || !p.id) {
    return null
  }

  const mapPoolToken = (
    token: LocalPoolDataSource['token0'] | undefined,
  ): PoolDataSourceGenerated['token0'] | undefined => {
    if (!token?.id) {
      return undefined
    }
    return { id: token.id }
  }

  const amountToValue = (amount: unknown): number | undefined => {
    if (amount == null) {
      return undefined
    }
    if (typeof amount === 'number' && Number.isFinite(amount)) {
      return amount
    }
    if (typeof amount === 'string') {
      const n = Number.parseFloat(amount)
      return Number.isFinite(n) ? n : undefined
    }
    if (typeof amount === 'object' && amount !== null && 'value' in amount) {
      return amountToValue((amount as { value?: unknown }).value)
    }
    return undefined
  }

  const supplyToNumber = (supply: unknown): number | undefined => {
    if (typeof supply === 'number' && Number.isFinite(supply)) {
      return supply
    }
    if (typeof supply === 'string') {
      const n = Number.parseFloat(supply)
      return Number.isFinite(n) ? n : undefined
    }
    return undefined
  }

  const mapped: PoolDataSourceGenerated = {
    id: p.id,
    address: toGraphQLTokenParentAddress(p.address),
    poolId: toGraphQLMaybeString(p.poolId),
    protocolVersion: p.protocolVersion,
    feeTier:
      typeof p.feeTier === 'number'
        ? p.feeTier
        : typeof p.feeTier === 'string'
        ? Number.parseInt(p.feeTier, 10)
        : undefined,
    txCount: typeof p.txCount === 'number' ? p.txCount : undefined,
    token0: mapPoolToken(p.token0),
    token1: mapPoolToken(p.token1),
    token0Supply: supplyToNumber(p.token0Supply),
    token1Supply: supplyToNumber(p.token1Supply),
  }

  const volume24h = amountToValue(p.volume24h)
  if (volume24h != null) {
    mapped.volume24h = { value: volume24h }
  }
  const totalLiquidity = amountToValue(p.totalLiquidity ?? p.totalLiquidityAmount)
  if (totalLiquidity != null) {
    mapped.totalLiquidity = { value: totalLiquidity }
  }
  const tvlChange = amountToValue(p.totalLiquidityPercentChange24h)
  if (tvlChange != null) {
    mapped.totalLiquidityPercentChange24h = { value: tvlChange }
  }
  if (p.hook && typeof p.hook === 'object') {
    mapped.hook = {
      id: toGraphQLMaybeString(p.hook.id),
      address: toGraphQLTokenParentAddress(p.hook.address),
    }
  }
  if (p.rewardsCampaign && typeof p.rewardsCampaign === 'object') {
    mapped.rewardsCampaign = {
      id: p.rewardsCampaign.id,
      boostedApr: p.rewardsCampaign.boostedApr,
      startTimestamp: p.rewardsCampaign.startTimestamp ?? undefined,
      endTimestamp: p.rewardsCampaign.endTimestamp ?? undefined,
      totalRewardAllocation: toGraphQLMaybeString(p.rewardsCampaign.totalRewardAllocation),
      distributedRewards: toGraphQLMaybeString(p.rewardsCampaign.distributedRewards),
    }
  }
  if (Array.isArray(p.historicalVolume) && p.historicalVolume[0]) {
    const first = p.historicalVolume[0]
    mapped.historicalVolume = {
      timestamp: first.timestamp,
      value: first.value,
    }
  }
  if (Array.isArray(p.priceHistory) && p.priceHistory[0]) {
    const first = p.priceHistory[0]
    mapped.priceHistory = {
      timestamp: first.timestamp,
      token0Price: first.token0Price,
      token1Price: first.token1Price,
    }
  }
  return mapped
}

function asPoolDataSourceGenerated(p: LocalPoolDataSource | null): PoolDataSourceGenerated | null {
  return mapLocalPoolToPoolDataSourceGenerated(p)
}

function mapLocalPoolsToPoolDataSourceGenerated(
  list: LocalPoolDataSource[],
): PoolDataSourceGenerated[] {
  const out: PoolDataSourceGenerated[] = []
  for (const p of list) {
    const mapped = mapLocalPoolToPoolDataSourceGenerated(p)
    if (mapped) {
      out.push(mapped)
    }
  }
  return out
}

/**
 * LocalPortfolioDataSource → PortfolioDataSourceGenerated.
 * Generated `tokenBalances` is singular; map the first local balance row.
 */
export function mapLocalPortfolioToPortfolioDataSourceGenerated(
  p: LocalPortfolioDataSource | null,
): PortfolioDataSourceGenerated | null {
  if (!p || typeof p !== 'object' || !p.id) {
    return null
  }

  const mapped: PortfolioDataSourceGenerated = {
    id: p.id,
    ownerAddress: toGraphQLMaybeString(p.ownerAddress),
  }

  const firstBalance = Array.isArray(p.tokenBalances) ? p.tokenBalances[0] : undefined
  if (firstBalance?.id && firstBalance.token?.id && firstBalance.token.chain != null) {
    const quantityNum =
      typeof firstBalance.quantity === 'number'
        ? firstBalance.quantity
        : typeof firstBalance.quantity === 'string'
        ? Number.parseFloat(firstBalance.quantity)
        : undefined
    mapped.tokenBalances = {
      id: firstBalance.id,
      quantity: Number.isFinite(quantityNum) ? quantityNum : undefined,
      isHidden: firstBalance.isHidden,
      denominatedValue: firstBalance.denominatedValue
        ? {
            id: firstBalance.denominatedValue.id,
            value: firstBalance.denominatedValue.value,
            currency:
              firstBalance.denominatedValue.currency != null
                ? String(firstBalance.denominatedValue.currency)
                : undefined,
          }
        : undefined,
      token: {
        id: firstBalance.token.id,
        chain: String(firstBalance.token.chain),
        address: toGraphQLTokenParentAddress(firstBalance.token.address),
        symbol: toGraphQLMaybeString(firstBalance.token.symbol),
        name: toGraphQLMaybeString(firstBalance.token.name),
        decimals: firstBalance.token.decimals,
        standard:
          firstBalance.token.standard != null ? String(firstBalance.token.standard) : undefined,
      },
    }
  }

  return mapped
}

function asPortfolioDataSourceGenerated(
  p: LocalPortfolioDataSource | null,
): PortfolioDataSourceGenerated | null {
  return mapLocalPortfolioToPortfolioDataSourceGenerated(p)
}

function mapLocalPortfoliosToPortfolioDataSourceGenerated(
  list: LocalPortfolioDataSource[],
): PortfolioDataSourceGenerated[] {
  const out: PortfolioDataSourceGenerated[] = []
  for (const p of list) {
    const mapped = mapLocalPortfolioToPortfolioDataSourceGenerated(p)
    if (mapped) {
      out.push(mapped)
    }
  }
  return out
}

/** 将 NFT 列表包装为 RestDataSourceGenerated.nftAssets 格式（edges + pageInfo） */
function wrapNftAssets(nfts: NFTAssetDataSourceStructure[]): RestDataSourceGenerated['nftAssets'] {
  if (!nfts.length) {
    return { edges: [], pageInfo: { hasNextPage: false, hasPreviousPage: false } }
  }
  return {
    edges: nfts.map((node, i) => ({ cursor: String(i), node: node as never })),
    pageInfo: { hasNextPage: false, hasPreviousPage: false },
  } as RestDataSourceGenerated['nftAssets']
}

/** 将 NFT 集合列表包装为 RestDataSourceGenerated.nftCollections 格式 */
function wrapNftCollections(
  collections: NFTCollectionDataSourceStructure[],
): RestDataSourceGenerated['nftCollections'] {
  if (!collections.length) {
    return { edges: [], pageInfo: { hasNextPage: false, hasPreviousPage: false } }
  }
  return {
    edges: collections.map((node, i) => ({ cursor: String(i), node: node as never })),
    pageInfo: { hasNextPage: false, hasPreviousPage: false },
  } as RestDataSourceGenerated['nftCollections']
}

/** Rest generated PoolTransaction row (v2/v3/v4 share the same required fields). */
type RestPoolTransactionRow = NonNullable<RestDataSourceGenerated['v2Transactions']>[number]

/**
 * LocalTransactionDataSource → Rest v2/v3/v4 transaction row.
 * Incomplete rows (missing id/hash/account) are omitted — no as-unknown.
 */
export function mapLocalTransactionToRestTransaction(
  tx: LocalTransactionDataSource,
  fallbackChain: Chain,
  version: 'V2' | 'V3' | 'V4',
): RestPoolTransactionRow | null {
  const id = tx.id ?? tx.hash ?? tx.transactionHash
  const hash = tx.hash ?? tx.transactionHash ?? id
  if (!id || !hash) {
    return null
  }
  const account = tx.account ?? tx.origin ?? tx.sender ?? tx.from
  if (!account) {
    return null
  }
  const chainStr =
    typeof tx.chain === 'string' && tx.chain.length > 0 ? tx.chain : String(fallbackChain)
  const token0Address = tx.token0?.address ?? ''
  const token1Address = tx.token1?.address ?? ''
  const token0Id = tx.token0?.id ?? `${chainStr}:${token0Address || 'unknown'}`
  const token1Id = tx.token1?.id ?? `${chainStr}:${token1Address || 'unknown'}`

  let usdNum = 0
  if (typeof tx.usdValue?.value === 'number' && Number.isFinite(tx.usdValue.value)) {
    usdNum = tx.usdValue.value
  } else if (typeof tx.amountUSD === 'number' && Number.isFinite(tx.amountUSD)) {
    usdNum = tx.amountUSD
  } else if (typeof tx.amountUSD === 'string') {
    const parsed = Number.parseFloat(tx.amountUSD)
    usdNum = Number.isFinite(parsed) ? parsed : 0
  }

  return {
    id: String(id),
    hash: String(hash),
    chain: chainStr,
    account,
    protocolVersion: version,
    timestamp: typeof tx.timestamp === 'number' ? tx.timestamp : 0,
    type: String(tx.type ?? 'SWAP'),
    token0: {
      id: token0Id,
      chain: chainStr,
      address: token0Address || undefined,
      symbol: tx.token0?.symbol ?? undefined,
      decimals: tx.token0?.decimals,
    },
    token1: {
      id: token1Id,
      chain: chainStr,
      address: token1Address || undefined,
      symbol: tx.token1?.symbol ?? undefined,
      decimals: tx.token1?.decimals,
    },
    token0Quantity: String(tx.token0Quantity ?? tx.amount0 ?? '0'),
    token1Quantity: String(tx.token1Quantity ?? tx.amount1 ?? '0'),
    usdValue: {
      id: tx.usdValue?.id ?? `${String(id)}:usd`,
      value: usdNum,
    },
  }
}

function mapLocalTransactionsToRest(
  txs: LocalTransactionDataSource[],
  chain: Chain,
  version: 'V2' | 'V3' | 'V4',
): NonNullable<RestDataSourceGenerated['v2Transactions']> {
  const out: RestPoolTransactionRow[] = []
  for (const tx of txs) {
    const mapped = mapLocalTransactionToRestTransaction(tx, chain, version)
    if (mapped) {
      out.push(mapped)
    }
  }
  return out
}

function mapLocalPoolToRestV3PoolsForTokenPair(
  p: LocalPoolDataSource,
): NonNullable<RestDataSourceGenerated['v3PoolsForTokenPair']> {
  const supplyToNumber = (supply: unknown): number | undefined => {
    if (typeof supply === 'number' && Number.isFinite(supply)) {
      return supply
    }
    if (typeof supply === 'string') {
      const n = Number.parseFloat(supply)
      return Number.isFinite(n) ? n : undefined
    }
    return undefined
  }
  return {
    feeTier: typeof p.feeTier === 'number' ? p.feeTier : undefined,
    token0Supply: supplyToNumber(p.token0Supply),
    token1Supply: supplyToNumber(p.token1Supply),
  }
}

/** 按 protocolVersion 过滤 Pool，返回 LocalPoolDataSource（供 resolver 使用，含 volumeUSD 等完整字段） */
function getPoolByVersion(
  chainId: number,
  poolAddress: string,
  version: 'V2' | 'V3' | 'V4',
): LocalPoolDataSource | null {
  if (LOCAL_DATA_MEMORY_CACHE_ENABLED && poolByLookupKeyAndVersionIndex) {
    const byChain = poolByLookupKeyAndVersionIndex.get(chainId)
    const byVersion = byChain?.get(version)
    if (byVersion) {
      const lower = poolAddress.toLowerCase()
      const hit = byVersion.get(lower) || byVersion.get(`${chainId.toString()}:${lower}`)
      if (hit) {
        return hit
      }
    }
  }
  const pool = getLocalPool(chainId, poolAddress)
  if (!pool) {
    return null
  }
  const pv = (pool.protocolVersion ?? '').toUpperCase()
  const match =
    (pv === 'V2' && version === 'V2') ||
    (pv === 'V3' && version === 'V3') ||
    (pv === 'V4' && version === 'V4')
  if (!match) {
    return null
  }
  return pool
}

function normalizeLowerStringArg(value: unknown): string {
  return (typeof value === 'string' ? value : String(value ?? '')).toLowerCase()
}

function normalizeChainIdArg(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * 创建本地数据源 API 实例，与 dataSourceInterfaces.generated.ts 接口完全对齐。
 * 可用于依赖注入或统一访问入口。
 *
 * @param options.preload - 是否在创建时预加载数据（默认 false）
 * @returns LocalDataSourceApi 实例
 */
export function createLocalDataSourceApi(options?: { preload?: boolean }): LocalDataSourceApi {
  if (options?.preload) {
    preloadUnifiedDataForStartup()
  }

  const getDataSourceImpl = (
    type: DataSourceType,
    ...args: unknown[]
  ): LocalDataSourceGetResult => {
    switch (type) {
      case 'token': {
        const [chain, address, context] = args as [Chain, Maybe<string>?, Record<string, unknown>?]
        return asTokenDataSourceGenerated(getLocalToken(chain, address, context))
      }
      case 'tokens': {
        const [chainId, context] = args as [number | string | undefined, Record<string, unknown>?]
        const list =
          chainId == null ? getLocalTokens(context) : getLocalTokensByChainId(chainId, context)
        return mapLocalTokensToTokenDataSourceGenerated(list)
      }
      case 'pool': {
        const chainId = normalizeChainIdArg(args[0])
        if (chainId === null) {
          return null
        }
        const addr = normalizeLowerStringArg(args[1])
        return asPoolDataSourceGenerated(getLocalPool(chainId, addr))
      }
      case 'pools': {
        const list =
          args[0] == null ? getLocalPools() : getLocalPoolsByChainId(args[0] as number | string)
        return mapLocalPoolsToPoolDataSourceGenerated(list)
      }
      case 'portfolio':
        return asPortfolioDataSourceGenerated(
          getLocalPortfolio(args[0] as string, args[1] as Chain | undefined),
        )
      case 'portfolios': {
        const [ownerAddresses, chains] = args as [string[] | undefined, Chain[] | undefined]
        const list = ownerAddresses?.length
          ? getLocalPortfoliosByOwnerAddresses(ownerAddresses, chains)
          : getLocalPortfolios()
        return mapLocalPortfoliosToPortfolioDataSourceGenerated(list)
      }
      case 'nftAssets': {
        const chain = args[0] as Chain | undefined
        const nfts = chain ? getLocalNftsByChain(chain) : getLocalNfts()
        return wrapNftAssets(nfts) as DataSourceRoot
      }
      case 'nftCollections': {
        const collections = getLocalNftCollections(args[0] as Chain)
        return wrapNftCollections(collections) as DataSourceRoot
      }
      case 'v2Pair': {
        const chainId = normalizeChainIdArg(args[0])
        if (chainId === null) {
          return null
        }
        const pa2 = normalizeLowerStringArg(args[1])
        return getPoolByVersion(chainId, pa2, 'V2')
      }
      case 'v3Pool': {
        const chainId = normalizeChainIdArg(args[0])
        if (chainId === null) {
          return null
        }
        const pa3 = normalizeLowerStringArg(args[1])
        return getPoolByVersion(chainId, pa3, 'V3')
      }
      case 'v4Pool': {
        const chainId = normalizeChainIdArg(args[0])
        if (chainId === null) {
          return null
        }
        const pa4 = normalizeLowerStringArg(args[1])
        return getPoolByVersion(chainId, pa4, 'V4')
      }
      case 'v3PoolsForTokenPair': {
        const chainId = normalizeChainIdArg(args[0])
        if (chainId === null) {
          return []
        }
        const t0 = normalizeLowerStringArg(args[1])
        const t1 = normalizeLowerStringArg(args[2])
        const pools = getLocalPoolsForTokenPairByVersion(chainId, t0, t1, 'V3')
        return pools.map(mapLocalPoolToRestV3PoolsForTokenPair)
      }
      case 'v2Transactions': {
        const chain = args[0] as Chain
        const tx = getLocalTransactionsByChainAndVersion(chain, 'V2')
        return mapLocalTransactionsToRest(tx, chain, 'V2')
      }
      case 'v3Transactions': {
        const chain = args[0] as Chain
        const tx = getLocalTransactionsByChainAndVersion(chain, 'V3')
        return mapLocalTransactionsToRest(tx, chain, 'V3')
      }
      case 'v4Transactions': {
        const chain = args[0] as Chain
        const tx = getLocalTransactionsByChainAndVersion(chain, 'V4')
        return mapLocalTransactionsToRest(tx, chain, 'V4')
      }
      default:
        return null
    }
  }

  return {
    token: (chain, address?, context?) =>
      asTokenDataSourceGenerated(getLocalToken(chain, address, context)),
    tokens: (chainId?: number | string, context?: Record<string, unknown>) => {
      if (chainId == null) {
        return mapLocalTokensToTokenDataSourceGenerated(getLocalTokens(context))
      }
      const normalizedChainId = normalizeChainIdArg(chainId)
      if (normalizedChainId === null) {
        return []
      }
      return mapLocalTokensToTokenDataSourceGenerated(
        getLocalTokensByChainId(normalizedChainId, context),
      )
    },
    pool: (chainId: number | string, poolAddress: string) => {
      const normalizedChainId = normalizeChainIdArg(chainId)
      if (normalizedChainId === null) {
        return null
      }
      return asPoolDataSourceGenerated(
        getLocalPool(normalizedChainId, normalizeLowerStringArg(poolAddress)),
      )
    },
    pools: (chainId?: number | string) => {
      if (chainId == null) {
        return mapLocalPoolsToPoolDataSourceGenerated(getLocalPools())
      }
      const normalizedChainId = normalizeChainIdArg(chainId)
      if (normalizedChainId === null) {
        return []
      }
      return mapLocalPoolsToPoolDataSourceGenerated(getLocalPoolsByChainId(normalizedChainId))
    },
    portfolio: (ownerAddress: string, chain?: Chain) => {
      if (typeof ownerAddress !== 'string' || ownerAddress.trim() === '') {
        return null
      }
      return asPortfolioDataSourceGenerated(getLocalPortfolio(ownerAddress, chain))
    },
    portfolios: (ownerAddresses?: string[], chains?: Chain[]) => {
      if (ownerAddresses != null && ownerAddresses.length > 0) {
        const normalizedOwnerAddresses = ownerAddresses.filter(
          (addr): addr is string => typeof addr === 'string' && addr.trim() !== '',
        )
        const normalizedChains = chains?.filter((chain): chain is Chain => chain != null)
        return mapLocalPortfoliosToPortfolioDataSourceGenerated(
          getLocalPortfoliosByOwnerAddresses(normalizedOwnerAddresses, normalizedChains),
        )
      }
      return mapLocalPortfoliosToPortfolioDataSourceGenerated(getLocalPortfolios())
    },
    tokenDataForMeta: (chain: Chain, address?: Maybe<string>) =>
      getLocalTokenDataForMeta(chain, address),
    poolDataForMeta: (chain: Chain, poolAddress: string) => {
      if (typeof poolAddress !== 'string' || poolAddress.trim() === '') {
        return null
      }
      return getLocalPoolDataForMeta(chain, normalizeLowerStringArg(poolAddress))
    },
    nftAssets: (chain?: Chain) => {
      const nfts = chain ? getLocalNftsByChain(chain) : getLocalNfts()
      return wrapNftAssets(nfts)
    },
    nftCollections: (chain) => wrapNftCollections(getLocalNftCollections(chain)),
    v2Pair: (chainId: number | string, poolAddress: string) => {
      if (typeof poolAddress !== 'string' || poolAddress.trim() === '') {
        return null
      }
      const normalizedChainId = normalizeChainIdArg(chainId)
      if (normalizedChainId === null) {
        return null
      }
      return getPoolByVersion(normalizedChainId, normalizeLowerStringArg(poolAddress), 'V2')
    },
    v3Pool: (chainId: number | string, poolAddress: string) => {
      if (typeof poolAddress !== 'string' || poolAddress.trim() === '') {
        return null
      }
      const normalizedChainId = normalizeChainIdArg(chainId)
      if (normalizedChainId === null) {
        return null
      }
      return getPoolByVersion(normalizedChainId, normalizeLowerStringArg(poolAddress), 'V3')
    },
    v4Pool: (chainId: number | string, poolAddress: string) => {
      if (typeof poolAddress !== 'string' || poolAddress.trim() === '') {
        return null
      }
      const normalizedChainId = normalizeChainIdArg(chainId)
      if (normalizedChainId === null) {
        return null
      }
      return getPoolByVersion(normalizedChainId, normalizeLowerStringArg(poolAddress), 'V4')
    },
    v3PoolsForTokenPair: (chainId: number | string, token0: string, token1: string) => {
      if (typeof token0 !== 'string' || token0.trim() === '') {
        return []
      }
      if (typeof token1 !== 'string' || token1.trim() === '') {
        return []
      }
      const normalizedChainId = normalizeChainIdArg(chainId)
      if (normalizedChainId === null) {
        return []
      }
      const pools = getLocalPoolsForTokenPairByVersion(
        normalizedChainId,
        normalizeLowerStringArg(token0),
        normalizeLowerStringArg(token1),
        'V3',
      )
      return pools.map(mapLocalPoolToRestV3PoolsForTokenPair)
    },
    v2Transactions: (chain) =>
      mapLocalTransactionsToRest(getLocalTransactionsByChainAndVersion(chain, 'V2'), chain, 'V2'),
    v3Transactions: (chain) =>
      mapLocalTransactionsToRest(getLocalTransactionsByChainAndVersion(chain, 'V3'), chain, 'V3'),
    v4Transactions: (chain) =>
      mapLocalTransactionsToRest(getLocalTransactionsByChainAndVersion(chain, 'V4'), chain, 'V4'),
    getDataSource: getDataSourceImpl,
    isAvailable: isLocalDataAvailable,
    preload: preloadUnifiedDataForStartup,
    clearCaches,
  }
}

/** 启动时缓存的 API 实例，供 getLocalDataSourceApi 使用 */
let _localDataSourceApi: LocalDataSourceApi | null = null

/**
 * 获取本地数据源 API 实例。首次调用时执行 bootstrap，后续返回缓存实例。
 * 供 metaWebDataService、cacheWarmup、resolvers 等统一使用。
 */
export function getLocalDataSourceApi(): LocalDataSourceApi {
  if (!_localDataSourceApi) {
    const { api } = bootstrapLocalDataSourceApi()
    _localDataSourceApi = api
  }
  return _localDataSourceApi
}

/**
 * 启动本地数据源 API：预加载数据并返回与 dataSourceInterfaces.generated.ts 对齐的 API 实例。
 * 建议在服务启动时调用，确保首笔请求无冷读。
 *
 * @returns { api: LocalDataSourceApi; stats: PreloadStats } 预加载统计信息及 API
 */
export function bootstrapLocalDataSourceApi(): {
  api: LocalDataSourceApi
  stats: ReturnType<typeof preloadUnifiedDataForStartup>
} {
  const stats = preloadUnifiedDataForStartup()
  const api = createLocalDataSourceApi({ preload: false })
  _localDataSourceApi = api
  return { api, stats }
}
