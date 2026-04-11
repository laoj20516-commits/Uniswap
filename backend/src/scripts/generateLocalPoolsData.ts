/**
 * Script to generate local pools data from subgraph
 *
 * This script fetches pool data (V2 pairs, V3 pools, V4 pools) from subgraph for configured chains
 * and saves to localPools.json (multi-chain single file) — **池子服务的权威数据源**（与 unifiedDataSource.json 分离）。
 * Default chain set = frontend Universe
 * (getChainsForLocalPoolGeneration: mainnets + optional testnets); useAllValidChains uses every
 * VALID_CHAINS entry except Solana/UnknownChain (e.g. includes Goerli if enabled in config).
 *
 * Features:
 * - Progress bar display
 * - Incremental updates (only updates missing data)
 * - Configurable batch size, delays, and other settings（batch 仅用于批次间延迟；批次内按链串行，避免并行改写共享 `localPools`）
 * - Supports V2, V3, and V4 protocol versions
 * - Multi-chain support
 * - V3/V4：子图若返回 sqrtPrice（及 liquidity），会写入本地池；并调用 normalizeLocalPoolV3V4TickInPlace
 *   统一 tick 与 sqrt（v3-sdk PRICE_BOUNDS）。GET_TOP_POOLS_SIMPLE 无 sqrt 时仍可由 TVL/价格推导 tick。
 * - 子图拉池列表（V2/V3/V4）默认 `subgraphQueryTimeoutMs` 120s；V4 使用较小 `first` 并在 simplified 超时后自动缩小 `first` 重试。可用 `GENERATE_LOCAL_POOLS_SUBGRAPH_TIMEOUT_MS` 覆盖。
 * - 子图请求失败时 warn/debug 会输出 Apollo 完整 `message`、`networkError.statusCode` 与 `networkError.result` 片段（可与 curl POST 同一 v4Url 对照）。
 * - V3：可选 `config.v3Ticks` 分页请求 `GET_POOL_TICKS_QUERY` 写入 `ticks[]`；`v3Ticks.queryTimeoutMs` 默认 90s，可用 `SUBGRAPH_TICKS_QUERY_TIMEOUT_MS` 覆盖。
 *   增量模式下仅对本轮 `needsUpdate` 写入的池子带新 ticks；旧池要补 ticks 可临时 `incrementalUpdate: false` 或等元数据过期再跑。
 * - 顶池列表的 `chainClient.query` 使用 `errorPolicy: 'none'`（覆盖客户端默认 `'all'`）：任一 GraphQL error 时 Promise reject，
 *   由脚本 catch 统一走 simplified / 空列表；成功 resolve 时不带 `result.errors`，与 prune 判定一致。
 * - `pruneChainProtocolOnEmptyFetch`（默认 true）：增量模式下，若某链某协议本子图为「权威空结果」（probe 通过、列表查询未判失败、
 *   子图列表字段为空且转换后池子数为 0），则从 `localPools.json` 中删除该链该协议下已有池子，避免子图已空而本地仍保留旧数据。
 * - 每链每协议写入后：若该链该协议本地条数仅略多于 `poolsPerChain`（≤ `poolsPerChain×10`），按 TVL cap 到 `poolsPerChain`；
 *   若条数远大于阈值则 **跳过 cap**（视为历史归档），避免误把数万条主网池砍成 100 条。
 *
 * Usage:
 *   npm run generate-local-pools
 *   or
 *   tsx server/src/scripts/generateLocalPoolsData.ts
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { isApolloError } from '@apollo/client/core/index.js'
import type { ServerError } from '@apollo/client/core/index.js'
import { createChainApolloClient, getChainId, getSubgraphUrlForProtocol } from '../graphql/client.js'
import type { Maybe, Nullable } from '../constants/chainAddresses.js'
import { VALID_CHAINS, getChainsForLocalPoolGeneration } from '../constants/chainAddresses.js'
import {
  GET_TOP_V2_PAIRS_QUERY,
  GET_TOP_V2_PAIRS_SIMPLE_QUERY,
  GET_TOP_POOLS_QUERY,
  GET_TOP_POOLS_SIMPLE_QUERY,
  GET_TOP_V4_POOLS_QUERY,
  GET_TOP_V4_POOLS_SIMPLE_QUERY,
  GET_POOL_TICKS_QUERY,
} from '../graphql/queries/poolQueries.js'
import {
  GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_UNI_BASE_FACTORIES_AND_LAUNCHED_TOKENS_QUERY,
  GET_V3_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V4_POOL_MANAGERS_AND_BUNDLES_ETH_QUERY,
} from '../graphql/queries/protocolQueries.js'
import type { Chain } from '../types/chain.js'
import { ProtocolVersion, Currency as CurrencyEnum } from '../types/graphql.js'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import type { LocalPoolDataSource, PoolToken, TokenStandard, V4PoolHookDataSource } from '../types/dataSource.types.js'
import { getLogger } from '../utils/logger.js'
import { isNativeTokenAddress, getNativeAddress } from '../graphql/utils/validation.js'
import { normalizeTimestampToUnix } from '../services/time-helpers/index.js'
import { cleanFeeTier } from '../graphql/utils/cleanup.js'
import { sanitizeAddress } from '../graphql/utils/validation.js'
import { getBackendWebDir, getBackendScriptsDir } from '../utils/runtimePaths.js'
import { normalizeLocalPoolV3V4TickInPlace, toBigIntSafeString } from '../services/quoteService.calculations.js'

// Try to import cli-progress, fallback to simple logging if not available
let cliProgress: typeof import('cli-progress') | null = null
try {
  cliProgress = await import('cli-progress')
} catch {
  // cli-progress not installed, will use simple logging
}

// File paths
const WEB_DATA_DIR = getBackendWebDir()
const LOCAL_POOLS_PATH = path.join(WEB_DATA_DIR, 'localPools.json')
const UNIFIED_DATA_SOURCE_PATH = path.join(WEB_DATA_DIR, 'unifiedDataSource.json')
const CONFIG_PATH = path.join(getBackendScriptsDir(), 'generateLocalPoolsData.config.json')

/**
 * Configuration interface for the local pools data generation script
 */
interface Config {
  batchSize: number
  delayBetweenBatches: number
  poolsPerChain: number
  incrementalUpdate: boolean
  /**
   * 增量模式下：权威空拉取时是否从 localPools 移除该链该协议版本的全部池子（见文件头说明）。
   * @default true
   */
  pruneChainProtocolOnEmptyFetch?: boolean
  progressBar: boolean
  /**
   * 是否将生成的池子合并进 unifiedDataSource.json 的 pools 数组。
   * 默认 false：仅维护 localPools.json，由 localDataService 统一加载；需要时再手动合并。
   */
  mergeIntoUnifiedDataSource?: boolean
  /**
   * 是否包含 SUPPORTED_TESTNET_CHAIN_IDS（与前端一致）。false 时仅主网 SUPPORTED_CHAIN_IDS。
   * @default true
   */
  includeTestnets?: boolean
  /**
   * true 时遍历 VALID_CHAINS 中除 Solana/UnknownChain 外的所有链（含 Goerli 等）；false（默认）时用 getChainsForLocalPoolGeneration。
   */
  useAllValidChains?: boolean
  /**
   * V2/V3/V4 顶池列表子图请求的 Apollo 超时（毫秒）。默认 120000；全局 SUBGRAPH_QUERY_TIMEOUT 常为 30000，易导致 V4 查询被中止。
   */
  subgraphQueryTimeoutMs?: number
  chains?: Record<string, boolean | { enabled: boolean; priority?: number }>
  protocolVersions?: {
    V2?: boolean
    V3?: boolean
    V4?: boolean
  }
  /**
   * V3 池子写入子图 ticks 到 `localPools[].ticks`（与 LocalPoolDataSource / getLocalPoolTicks 一致）
   */
  v3Ticks?: {
    /** 默认 true；设为 false 不写 ticks（与旧行为一致） */
    enabled?: boolean
    /** 单池最多拉取条数，控制 JSON 体积 */
    maxTicksPerPool?: number
    /** 子图每页 first */
    pageSize?: number
    /** 池与池之间的间隔，降低 gateway 限流风险 */
    delayMsBetweenPools?: number
    /**
     * true：若内存里该池对象已有非空 ticks（例如从 existing 合并而来）则跳过
     * 本轮 fetch 的新对象一般无 ticks，主要为未来扩展保留
     */
    skipIfTicksPresent?: boolean
    /**
     * 单次子图 HTTP 请求超时（毫秒）。ticks 分页查询易触发 gateway 慢响应，默认 90000；
     * 未设置时仍可由环境变量 SUBGRAPH_TICKS_QUERY_TIMEOUT_MS 覆盖（与 V3PoolResolver 一致）。
     */
    queryTimeoutMs?: number
  }
}

const DEFAULT_CONFIG: Config = {
  batchSize: 5,
  delayBetweenBatches: 2000,
  poolsPerChain: 100,
  incrementalUpdate: true,
  pruneChainProtocolOnEmptyFetch: true,
  progressBar: true,
  mergeIntoUnifiedDataSource: false,
  includeTestnets: true,
  useAllValidChains: false,
  subgraphQueryTimeoutMs: 120_000,
  protocolVersions: {
    V2: true,
    V3: true,
    V4: true,
  },
  v3Ticks: {
    enabled: true,
    maxTicksPerPool: 500,
    pageSize: 250,
    delayMsBetweenPools: 200,
    skipIfTicksPresent: false,
    /** 高于 SUBGRAPH_QUERY_TIMEOUT 默认 30s，减少 ticks 分页被 AbortSignal 中止 */
    queryTimeoutMs: 90_000,
  },
}

/**
 * Use LocalPoolDataSource type directly instead of defining a separate interface
 * This ensures type consistency with the actual data structure
 */
type LocalPool = LocalPoolDataSource

type ProtocolVersionStr = 'V2' | 'V3' | 'V4'

interface FetchPoolsForChainResult {
  pools: LocalPool[]
  /** true：可与 pruneChainProtocolOnEmptyFetch 一起从 localPools 删掉该链该协议旧数据 */
  pruneChainProtocolIfEmpty: boolean
}

/** 从内存中的 localPools 移除指定链 + 协议版本（返回删除条数） */
function removeLocalPoolsForChainProtocol(
  localPools: LocalPool[],
  chain: Chain,
  chainId: number,
  protocolVersion: ProtocolVersionStr,
): number {
  const before = localPools.length
  const kept = localPools.filter(
    (p) => !(p.chain === chain && p.chainId === chainId && p.protocolVersion === protocolVersion),
  )
  localPools.length = 0
  localPools.push(...kept)
  return before - localPools.length
}

function parseAmountToNumberForSort(value: unknown): number {
  if (value == null) {
    return 0
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0
  }
  const s = String(value).trim().replace(/,/g, '')
  if (s === '') {
    return 0
  }
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

/** 与顶池列表 orderBy totalValueLockedUSD 对齐的本地排序键（用于 cap） */
function localPoolTvlUsdForCap(pool: LocalPool): number {
  const tvl = parseAmountToNumberForSort(pool.totalValueLockedUSD)
  if (tvl > 0) {
    return tvl
  }
  return parseAmountToNumberForSort(pool.reserveUSD)
}

/** 超过 `maxPools * factor` 条视为归档库，不做 TVL cap（防止主网等数万行被砍成 top N） */
const LOCAL_POOLS_CAP_SKIP_ABOVE_POOLS_PER_CHAIN_FACTOR = 10

/**
 * 将 `localPools` 中同一 chain + chainId + protocolVersion 的条数限制为最多 `maxPools`（保留 TVL 最高者）。
 * 仅当条数 ≤ maxPools×LOCAL_POOLS_CAP_SKIP_ABOVE_POOLS_PER_CHAIN_FACTOR 时执行；否则返回 0 并 warn。
 * @returns 删除条数
 */
function capLocalPoolsForChainProtocol(
  localPools: LocalPool[],
  chain: Chain,
  chainId: number,
  protocolVersion: ProtocolVersionStr,
  maxPools: number,
): number {
  if (maxPools <= 0) {
    return 0
  }
  const matched = localPools.filter(
    (p) => p.chain === chain && p.chainId === chainId && p.protocolVersion === protocolVersion,
  )
  if (matched.length <= maxPools) {
    return 0
  }
  const capSkipAbove = maxPools * LOCAL_POOLS_CAP_SKIP_ABOVE_POOLS_PER_CHAIN_FACTOR
  if (matched.length > capSkipAbove) {
    getLogger().warn(
      `Skip TVL cap for ${protocolVersion} on ${chain} (chainId: ${chainId}): ${matched.length} local rows > poolsPerChain×${LOCAL_POOLS_CAP_SKIP_ABOVE_POOLS_PER_CHAIN_FACTOR}=${capSkipAbove} (archival-scale; not trimming to ${maxPools})`,
    )
    return 0
  }
  matched.sort((a, b) => {
    const d = localPoolTvlUsdForCap(b) - localPoolTvlUsdForCap(a)
    if (d !== 0) {
      return d
    }
    return a.id.localeCompare(b.id)
  })
  const keepIds = new Set(matched.slice(0, maxPools).map((p) => p.id))
  const before = localPools.length
  const next = localPools.filter(
    (p) =>
      !(p.chain === chain && p.chainId === chainId && p.protocolVersion === protocolVersion) ||
      keepIds.has(p.id),
  )
  localPools.length = 0
  localPools.push(...next)
  return before - localPools.length
}

/** 子图 pool 上的 sqrtPrice / liquidity 拷入 LocalPool（字符串），供 tick 规范化与报价使用 */
function assignV3V4SqrtLiquidityFromSubgraph(subgraphPool: any, target: LocalPoolDataSource): void {
  if (subgraphPool.sqrtPrice != null && String(subgraphPool.sqrtPrice).trim() !== '') {
    const normalized = toBigIntSafeString(String(subgraphPool.sqrtPrice))
    if (normalized !== '0') {
      target.sqrtPrice = normalized
    }
  }
  if (subgraphPool.liquidity != null && String(subgraphPool.liquidity).trim() !== '') {
    const normalized = toBigIntSafeString(String(subgraphPool.liquidity))
    if (normalized !== '0') {
      target.liquidity = normalized
    }
  }
}

/**
 * Load configuration from file or use defaults
 */
function loadConfig(): Config {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const configContent = fs.readFileSync(CONFIG_PATH, 'utf-8')
      const fileConfig = JSON.parse(configContent) as Partial<Config>
      return {
        ...DEFAULT_CONFIG,
        ...fileConfig,
        v3Ticks: { ...DEFAULT_CONFIG.v3Ticks, ...fileConfig.v3Ticks },
        protocolVersions: { ...DEFAULT_CONFIG.protocolVersions, ...fileConfig.protocolVersions },
      }
    }
  } catch (error) {
    getLogger().warn(`Failed to load config from ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}, using defaults`)
  }
  return DEFAULT_CONFIG
}

/** 本子图脚本拉池列表（V2/V3/V4）的 Apollo 超时：GENERATE_LOCAL_POOLS_SUBGRAPH_TIMEOUT_MS → config.subgraphQueryTimeoutMs → 默认 120s */
function resolveSubgraphListQueryTimeoutMs(config: Config): number {
  const envRaw = process.env.GENERATE_LOCAL_POOLS_SUBGRAPH_TIMEOUT_MS
  if (envRaw != null && String(envRaw).trim() !== '') {
    const n = parseInt(String(envRaw), 10)
    if (Number.isFinite(n) && n > 0) {
      return Math.min(300_000, Math.max(1_000, n))
    }
  }
  const ms =
    config.subgraphQueryTimeoutMs != null && config.subgraphQueryTimeoutMs > 0
      ? config.subgraphQueryTimeoutMs
      : 120_000
  return Math.min(300_000, Math.max(1_000, ms))
}

/** V3 ticks 子图客户端超时：env 优先，否则 config.v3Ticks.queryTimeoutMs，夹在 1s–300s */
function resolveV3TicksQueryTimeoutMs(config: Config): number {
  const envRaw = process.env.SUBGRAPH_TICKS_QUERY_TIMEOUT_MS
  if (envRaw != null && String(envRaw).trim() !== '') {
    const n = parseInt(String(envRaw), 10)
    if (Number.isFinite(n) && n > 0) {
      return Math.min(300_000, Math.max(1_000, n))
    }
  }
  const merged = { ...DEFAULT_CONFIG.v3Ticks, ...config.v3Ticks }
  const ms = merged.queryTimeoutMs ?? 90_000
  return Math.min(300_000, Math.max(1_000, ms))
}

/**
 * Load existing local pools data
 */
function loadExistingData(): LocalPool[] {
  try {
    if (fs.existsSync(LOCAL_POOLS_PATH)) {
      const dataContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
      return JSON.parse(dataContent) as LocalPool[]
    }
  } catch (error) {
    getLogger().warn(`Failed to load existing data from ${LOCAL_POOLS_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return []
}

/**
 * Check if pool needs update (incremental mode)
 */
function needsUpdate(existingPools: LocalPool[], poolId: string, chain: Chain, chainId: number): boolean {
  if (existingPools.length === 0) {
    return true
  }

  const existingPool = existingPools.find(
    (p) => p.id === poolId && p.chain === chain && p.chainId === chainId
  )

  if (!existingPool) {
    return true // Pool not in existing data, needs update
  }

  // Check if data is stale (older than 1 day)
  const now = getCurrentUnixTimestamp()
  const staleThreshold = now - 86400 // 1 day
  const updatedAt = existingPool.updatedAt || existingPool.createdAt || 0
  if (updatedAt < staleThreshold) {
    return true // Data is stale, needs update
  }

  return false // Data is fresh, skip update
}

/**
 * Extract token address from token ID and normalize to frontend format
 */
function extractAndNormalizeTokenAddress(tokenId: string, chain: Chain, _chainId: number | undefined | null = null): { address: string; standard: TokenStandard } {
  let address: string
  if (tokenId.includes(':')) {
    address = tokenId.split(':')[1]
  } else {
    address = tokenId
  }

  // Normalize native token addresses to frontend format
  if (isNativeTokenAddress(address)) {
    address = getNativeAddress(chain)
    return { address, standard: 'NATIVE' as TokenStandard }
  }

  return { address, standard: 'ERC20' as TokenStandard }
}

/**
 * Validate and fix pool address
 * Supports both standard Ethereum addresses (42 chars) and V4 pool hashes (64 chars)
 */
function validateAndFixPoolAddress(address: Maybe<string>, poolId: string, protocolVersion?: 'V2' | 'V3' | 'V4'): Nullable<string> {
  if (!address || typeof address !== 'string') {
    return null
  }

  const trimmed = address.trim().toLowerCase()

  // V4 pools use 64-character hashes (0x + 62 hex characters)
  if (protocolVersion === 'V4') {
    if (/^0x[a-f0-9]{62}$/.test(trimmed)) {
      return trimmed
    }
    // If it's longer than 64, take first 64 characters
    if (trimmed.startsWith('0x') && trimmed.length >= 64) {
      const normalized = trimmed.substring(0, 64)
      if (/^0x[a-f0-9]{62}$/.test(normalized)) {
        return normalized
      }
    }
    // If it's shorter but valid hex, it might be truncated (unlikely for V4)
    getLogger().warn(`Invalid V4 pool address format: ${address} (expected 64 chars, got ${trimmed.length})`)
    return null
  }

  // V2/V3 pools use standard 42-character Ethereum addresses (0x + 40 hex)
  // Try to sanitize the address
  const sanitized = sanitizeAddress(address)
  if (sanitized) {
    return sanitized.toLowerCase()
  }

  // If address is truncated (starts with 0x but shorter than 42 chars), try to pad it
  if (trimmed.startsWith('0x') && trimmed.length > 2 && trimmed.length < 42) {
    const hexPart = trimmed.slice(2)
    if (/^[a-f0-9]+$/.test(hexPart) && hexPart.length >= 8) {
      const padded = '0x' + hexPart.padEnd(40, '0')
      if (/^0x[a-f0-9]{40}$/.test(padded)) {
        getLogger().debug(`Fixed truncated pool address: ${address} -> ${padded}`)
        return padded
      }
    }
  }

  getLogger().warn(`Invalid pool address format: ${address} (poolId: ${poolId}, protocolVersion: ${protocolVersion || 'unknown'})`)
  return null
}

/**
 * Extract numeric value from various formats (string, number, object with value property)
 */
function extractNumericValue(value: any, defaultValue: number = 0): number {
  if (typeof value === 'number') {
    return isFinite(value) ? value : defaultValue
  }
  if (typeof value === 'string') {
    const parsed = parseFloat(value)
    return isFinite(parsed) ? parsed : defaultValue
  }
  if (value && typeof value === 'object' && 'value' in value) {
    return extractNumericValue(value.value, defaultValue)
  }
  return defaultValue
}

/**
 * Normalize timestamp to 32-bit signed integer range (seconds)
 * Uses normalizeTimestampToUnix utility for consistency
 */
function normalizeTimestamp(timestamp: number | string | undefined | null): number {
  const normalized = normalizeTimestampToUnix(timestamp)
  if (normalized !== null) {
    return normalized
  }
  // Fallback to current timestamp if normalization fails
  return getCurrentUnixTimestamp()
}

/**
 * Transform V2 pair data to LocalPool format
 */
function transformV2Pair(pair: any, chain: Chain, chainId: number): LocalPool | null {
  // Validate pool address
  const poolAddress = validateAndFixPoolAddress(pair.id, pair.id || 'unknown')
  if (!poolAddress) {
    getLogger().warn(`Skipping V2 pair with invalid address: ${pair.id} (chain: ${chain})`)
    return null
  }

  const token0Info = extractAndNormalizeTokenAddress(pair.token0.id, chain, chainId)
  const token1Info = extractAndNormalizeTokenAddress(pair.token1.id, chain, chainId)

  const token0: PoolToken = {
    __typename: 'Token',
    id: `${chainId}:${token0Info.address}`,
    address: token0Info.address,
    chain,
    decimals: pair.token0.decimals ? parseInt(String(pair.token0.decimals)) : 18,
    name: pair.token0.name || '',
    symbol: pair.token0.symbol || '',
    standard: token0Info.standard,
    ...(pair.token0.priceUSD != null && String(pair.token0.priceUSD).trim() !== ''
      ? { priceUSD: String(pair.token0.priceUSD) }
      : {}),
  }

  const token1: PoolToken = {
    __typename: 'Token',
    id: `${chainId}:${token1Info.address}`,
    address: token1Info.address,
    chain,
    decimals: pair.token1.decimals ? parseInt(String(pair.token1.decimals)) : 18,
    name: pair.token1.name || '',
    symbol: pair.token1.symbol || '',
    standard: token1Info.standard,
    ...(pair.token1.priceUSD != null && String(pair.token1.priceUSD).trim() !== ''
      ? { priceUSD: String(pair.token1.priceUSD) }
      : {}),
  }

  return {
    context: {},
    id: poolAddress,
    address: poolAddress, // V2/V3 pools use address field
    chain,
    chainId,
    protocolVersion: 'V2',
    token0,
    token1,
    token0Supply: pair.reserve0 || '0',
    token1Supply: pair.reserve1 || '0',
    totalLiquidity: pair.reserveUSD || '0',
    token0Price: pair.token0.priceUSD ? extractNumericValue(pair.token0.priceUSD) : undefined,
    token1Price: pair.token1.priceUSD ? extractNumericValue(pair.token1.priceUSD) : undefined,
    txCount: pair.txCount || 0,
    volumeUSD: {
      __typename: 'Amount',
      id: `${poolAddress}_volumeUSD`,
      value: extractNumericValue(pair.volumeUSD),
      currency: CurrencyEnum.Usd,
    },
    volume30d: (() => {
      const volume24h = extractNumericValue(pair.volumeUSD)
      // Calculate 30-day volume from 24h volume: volume24h * 30
      // This is an estimate assuming consistent daily volume
      const volume30d = volume24h > 0 ? volume24h * 30 : undefined
      return volume30d !== undefined && volume30d > 0
        ? {
            __typename: 'Amount' as const,
            id: `${poolAddress}_volume30d`,
            value: volume30d,
            currency: CurrencyEnum.Usd,
          }
        : undefined
    })(),
    totalValueLockedUSD: {
      __typename: 'Amount',
      id: `${poolAddress}_tvlUSD`,
      value: extractNumericValue(pair.reserveUSD),
      currency: CurrencyEnum.Usd,
    },
    // V2 specific fields
    reserveUSD: extractNumericValue(pair.reserveUSD),
    reserve0: pair.reserve0 || '0',
    reserve1: pair.reserve1 || '0',
    createdAt: normalizeTimestamp(pair.createdAtTimestamp),
    createdAtTimestamp: normalizeTimestamp(pair.createdAtTimestamp),
    updatedAt: getCurrentUnixTimestamp(),
  }
}

/**
 * Transform V3 pool data to LocalPool format
 */
function transformV3Pool(pool: any, chain: Chain, chainId: number): LocalPool | null {
  // Validate pool address
  const poolAddress = validateAndFixPoolAddress(pool.id, pool.id || 'unknown')
  if (!poolAddress) {
    getLogger().warn(`Skipping V3 pool with invalid address: ${pool.id} (chain: ${chain})`)
    return null
  }

  const token0Info = extractAndNormalizeTokenAddress(pool.token0.id, chain, chainId)
  const token1Info = extractAndNormalizeTokenAddress(pool.token1.id, chain, chainId)

  const token0: PoolToken = {
    __typename: 'Token',
    id: `${chainId}:${token0Info.address}`,
    address: token0Info.address,
    chain,
    decimals: pool.token0.decimals ? parseInt(String(pool.token0.decimals)) : 18,
    name: pool.token0.name || '',
    symbol: pool.token0.symbol || '',
    standard: token0Info.standard,
    ...(pool.token0.priceUSD != null && String(pool.token0.priceUSD).trim() !== ''
      ? { priceUSD: String(pool.token0.priceUSD) }
      : {}),
  }

  const token1: PoolToken = {
    __typename: 'Token',
    id: `${chainId}:${token1Info.address}`,
    address: token1Info.address,
    chain,
    decimals: pool.token1.decimals ? parseInt(String(pool.token1.decimals)) : 18,
    name: pool.token1.name || '',
    symbol: pool.token1.symbol || '',
    standard: token1Info.standard,
    ...(pool.token1.priceUSD != null && String(pool.token1.priceUSD).trim() !== ''
      ? { priceUSD: String(pool.token1.priceUSD) }
      : {}),
  }

  // Clean feeTier to ensure it's a valid integer in basis points
  const feeTier = cleanFeeTier(pool.feeTier)

  /** 池级 token0Price/token1Price（子图：token1/token0 价格比）优先于 Token.priceUSD，便于 deriveV3SqrtRatioX96FromLocalPoolData */
  const poolToken0PriceNum = ((): number | undefined => {
    if (pool.token0Price != null && String(pool.token0Price).trim() !== '') {
      const n = parseFloat(String(pool.token0Price))
      return Number.isFinite(n) ? n : undefined
    }
    if (pool.token0?.priceUSD != null && String(pool.token0.priceUSD).trim() !== '') {
      const n = parseFloat(String(pool.token0.priceUSD))
      return Number.isFinite(n) ? n : undefined
    }
    return undefined
  })()
  const poolToken1PriceNum = ((): number | undefined => {
    if (pool.token1Price != null && String(pool.token1Price).trim() !== '') {
      const n = parseFloat(String(pool.token1Price))
      return Number.isFinite(n) ? n : undefined
    }
    if (pool.token1?.priceUSD != null && String(pool.token1.priceUSD).trim() !== '') {
      const n = parseFloat(String(pool.token1.priceUSD))
      return Number.isFinite(n) ? n : undefined
    }
    return undefined
  })()

  const result: LocalPool = {
    context: {},
    id: poolAddress,
    address: poolAddress, // V2/V3 pools use address field
    chain,
    chainId,
    protocolVersion: 'V3',
    feeTier: feeTier !== null ? feeTier : '3000',
    token0,
    token1,
    token0Supply: pool.totalValueLockedToken0 || '0',
    token1Supply: pool.totalValueLockedToken1 || '0',
    totalLiquidity: pool.totalValueLockedUSD || '0',
    token0Price: poolToken0PriceNum,
    token1Price: poolToken1PriceNum,
    txCount: pool.txCount || 0,
    volumeUSD: {
      __typename: 'Amount',
      id: `${poolAddress}_volumeUSD`,
      value: parseFloat(pool.volumeUSD || '0'),
      currency: CurrencyEnum.Usd,
    },
    volume30d: (() => {
      const volume24h = parseFloat(pool.volumeUSD || '0')
      // Calculate 30-day volume from 24h volume: volume24h * 30
      // This is an estimate assuming consistent daily volume
      const volume30d = volume24h > 0 ? volume24h * 30 : undefined
      return volume30d !== undefined && volume30d > 0
        ? {
            __typename: 'Amount' as const,
            id: `${poolAddress}_volume30d`,
            value: volume30d,
            currency: CurrencyEnum.Usd,
          }
        : undefined
    })(),
    totalValueLockedUSD: {
      __typename: 'Amount',
      id: `${poolAddress}_tvlUSD`,
      value: parseFloat(pool.totalValueLockedUSD || '0'),
      currency: CurrencyEnum.Usd,
    },
    createdAt: normalizeTimestamp(pool.createdAtTimestamp),
    createdAtTimestamp: normalizeTimestamp(pool.createdAtTimestamp),
    updatedAt: getCurrentUnixTimestamp(),
  }
  assignV3V4SqrtLiquidityFromSubgraph(pool, result)
  normalizeLocalPoolV3V4TickInPlace(result)
  return result
}

/**
 * Transform V4 pool data to LocalPool format
 */
function transformV4Pool(pool: any, chain: Chain, chainId: number): LocalPool | null {
  // Validate pool address (V4 uses 64-character hashes)
  const poolAddress = validateAndFixPoolAddress(pool.id, pool.id || 'unknown', 'V4')
  if (!poolAddress) {
    getLogger().warn(`Skipping V4 pool with invalid address: ${pool.id} (chain: ${chain})`)
    return null
  }

  // V4 pools use poolId (64-char hash) instead of address
  const poolId = poolAddress

  const token0Info = extractAndNormalizeTokenAddress(pool.token0.id, chain, chainId)
  const token1Info = extractAndNormalizeTokenAddress(pool.token1.id, chain, chainId)

  const token0: PoolToken = {
    __typename: 'Token',
    id: `${chainId}:${token0Info.address}`,
    address: token0Info.address,
    chain,
    decimals: pool.token0.decimals ? parseInt(String(pool.token0.decimals)) : 18,
    name: pool.token0.name || '',
    symbol: pool.token0.symbol || '',
    standard: token0Info.standard,
    ...(pool.token0.priceUSD != null && String(pool.token0.priceUSD).trim() !== ''
      ? { priceUSD: String(pool.token0.priceUSD) }
      : {}),
  }

  const token1: PoolToken = {
    __typename: 'Token',
    id: `${chainId}:${token1Info.address}`,
    address: token1Info.address,
    chain,
    decimals: pool.token1.decimals ? parseInt(String(pool.token1.decimals)) : 18,
    name: pool.token1.name || '',
    symbol: pool.token1.symbol || '',
    standard: token1Info.standard,
    ...(pool.token1.priceUSD != null && String(pool.token1.priceUSD).trim() !== ''
      ? { priceUSD: String(pool.token1.priceUSD) }
      : {}),
  }

  // Clean feeTier to ensure it's a valid integer in basis points
  const feeTier = cleanFeeTier(pool.feeTier)

  const poolToken0PriceNumV4 = ((): number | undefined => {
    if (pool.token0Price != null && String(pool.token0Price).trim() !== '') {
      const n = parseFloat(String(pool.token0Price))
      return Number.isFinite(n) ? n : undefined
    }
    if (pool.token0?.priceUSD != null && String(pool.token0.priceUSD).trim() !== '') {
      const n = parseFloat(String(pool.token0.priceUSD))
      return Number.isFinite(n) ? n : undefined
    }
    return undefined
  })()
  const poolToken1PriceNumV4 = ((): number | undefined => {
    if (pool.token1Price != null && String(pool.token1Price).trim() !== '') {
      const n = parseFloat(String(pool.token1Price))
      return Number.isFinite(n) ? n : undefined
    }
    if (pool.token1?.priceUSD != null && String(pool.token1.priceUSD).trim() !== '') {
      const n = parseFloat(String(pool.token1.priceUSD))
      return Number.isFinite(n) ? n : undefined
    }
    return undefined
  })()

  // Extract hook information from V4 pool
  // V4 subgraph returns hooks as an array, but we need a single hook object
  // For now, we'll use the first hook if available, or set to null
  let hook: V4PoolHookDataSource | null = null
  if (pool.hooks && Array.isArray(pool.hooks) && pool.hooks.length > 0) {
    // V4 subgraph returns hooks as an array of addresses
    // We need to construct a hook object with id and address
    const hookAddress = pool.hooks[0]
    if (hookAddress && typeof hookAddress === 'string' && hookAddress.trim().length > 0) {
      // Validate hook address (should be 42-char Ethereum address)
      const trimmedAddress = hookAddress.trim().toLowerCase()
      if (/^0x[a-f0-9]{40}$/.test(trimmedAddress)) {
        hook = {
          id: trimmedAddress, // Use address as id for V4 hooks
          address: trimmedAddress,
          __typename: 'V4PoolHook',
        }
      }
    }
  } else if (pool.hook) {
    // If hook is already an object (from local data or other sources)
    if (typeof pool.hook === 'object' && pool.hook.address && typeof pool.hook.address === 'string') {
      const hookAddress = pool.hook.address.trim().toLowerCase()
      if (/^0x[a-f0-9]{40}$/.test(hookAddress)) {
        hook = {
          id: pool.hook.id || hookAddress,
          address: hookAddress,
          __typename: 'V4PoolHook',
        }
      }
    }
  }

  const result: LocalPool = {
    context: {},
    id: poolAddress,
    poolId, // V4 pools use poolId field
    chain,
    chainId,
    protocolVersion: 'V4',
    feeTier: feeTier !== null ? feeTier : '3000',
    hook, // V4 pools require hook field (can be null)
    token0,
    token1,
    token0Supply: pool.totalValueLockedToken0 || '0',
    token1Supply: pool.totalValueLockedToken1 || '0',
    totalLiquidity: pool.totalValueLockedUSD || '0',
    token0Price: poolToken0PriceNumV4,
    token1Price: poolToken1PriceNumV4,
    txCount: pool.txCount || 0,
    volumeUSD: {
      __typename: 'Amount',
      id: `${poolId}_volumeUSD`,
      value: parseFloat(pool.volumeUSD || '0'),
      currency: CurrencyEnum.Usd,
    },
    volume30d: (() => {
      const volume24h = parseFloat(pool.volumeUSD || '0')
      // Calculate 30-day volume from 24h volume: volume24h * 30
      // This is an estimate assuming consistent daily volume
      const volume30d = volume24h > 0 ? volume24h * 30 : undefined
      return volume30d !== undefined && volume30d > 0
        ? {
            __typename: 'Amount' as const,
            id: `${poolId}_volume30d`,
            value: volume30d,
            currency: CurrencyEnum.Usd,
          }
        : undefined
    })(),
    totalValueLockedUSD: {
      __typename: 'Amount',
      id: `${poolId}_tvlUSD`,
      value: parseFloat(pool.totalValueLockedUSD || '0'),
      currency: CurrencyEnum.Usd,
    },
    createdAt: normalizeTimestamp(pool.createdAtTimestamp),
    createdAtTimestamp: normalizeTimestamp(pool.createdAtTimestamp),
    updatedAt: getCurrentUnixTimestamp(),
  }
  assignV3V4SqrtLiquidityFromSubgraph(pool, result)
  normalizeLocalPoolV3V4TickInPlace(result)
  return result
}

type ChainApolloClientInstance = ReturnType<typeof createChainApolloClient>

interface SubgraphV3TickRow {
  id?: string
  tickIdx?: number | string
  liquidityGross?: number | string
  liquidityNet?: number | string
  price0?: number | string
  price1?: number | string
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const SUBGRAPH_ERROR_LOG_SNIPPET_MAX = 2000

function truncateForLog(s: string, max = SUBGRAPH_ERROR_LOG_SNIPPET_MAX): string {
  if (s.length <= max) {
    return s
  }
  return `${s.slice(0, max)}… (${s.length} chars total)`
}

function stringifyNetworkResult(result: unknown): string {
  if (result === undefined || result === null) {
    return ''
  }
  if (typeof result === 'string') {
    return truncateForLog(result)
  }
  try {
    return truncateForLog(JSON.stringify(result))
  } catch {
    return truncateForLog(String(result))
  }
}

/** Apollo `query` 失败时输出完整 message、HTTP status、响应体片段（便于对照 curl / 网关）。 */
function formatSubgraphApolloError(err: unknown): string {
  if (err == null) {
    return 'unknown error'
  }
  if (err instanceof Error && isApolloError(err)) {
    const lines: string[] = [`message=${err.message}`]
    if (err.graphQLErrors?.length) {
      lines.push(`graphQLErrors=${err.graphQLErrors.map((e) => e.message).join(' | ')}`)
    }
    const ne = err.networkError
    if (ne) {
      lines.push(`networkError.name=${ne.name}`)
      lines.push(`networkError.message=${ne.message}`)
      const se = ne as ServerError
      if (typeof se.statusCode === 'number') {
        lines.push(`networkError.statusCode=${se.statusCode}`)
      }
      if ('result' in se && se.result !== undefined) {
        const body = stringifyNetworkResult(se.result)
        if (body) {
          lines.push(`networkError.result=${body}`)
        }
      }
    }
    return lines.join('\n')
  }
  if (err instanceof Error) {
    return `message=${err.message}`
  }
  return String(err)
}

/**
 * generateLocalPoolsData 顶池列表专用：覆盖链上 Apollo 默认 `errorPolicy: 'all'`。
 * 有 GraphQL error 时 query reject，由 catch 走 simplified / 空列表，避免 `result.errors` 与 resolve 混用。
 */
const SUBGRAPH_LIST_QUERY_OPTIONS = {
  fetchPolicy: 'network-only' as const,
  errorPolicy: 'none' as const,
}

/** 子串匹配用：合并顶层 message 与 graphQLErrors（子图不可用、字段缺失多在 graphQLErrors）。 */
function joinApolloErrorMessagesForMatch(err: unknown): string {
  if (err instanceof Error && isApolloError(err)) {
    const parts = [err.message, ...(err.graphQLErrors?.map((e) => e.message) ?? [])]
    return parts.join(' ')
  }
  return err instanceof Error ? err.message : String(err)
}

function isSubgraphNotFoundOrNoAllocationsMessage(msg: string): boolean {
  return msg.includes('subgraph not found') || msg.includes('no allocations')
}

/** full 列表因 priceUSD / 未声明字段失败时，`errorPolicy: 'none'` 下以 ApolloError 抛出 */
function isLikelyPriceUsdOrMissingFieldGraphQLError(err: unknown): boolean {
  const m = joinApolloErrorMessagesForMatch(err)
  return /priceUSD|priceusd/i.test(m) || /no field|cannot query field|Field .* not found/i.test(m)
}

/** 日志用：隐藏 gateway URL 路径中的 API key 段（把 /api/ 与下一路径段之间的 token 打成 ***） */
function redactSubgraphUrlForLog(url: string): string {
  return url.replace(/(\/api\/)[^/]+(\/)/i, '$1***$2')
}

/**
 * 子图列表：至少一次 `query` 已成功 resolve，且 data 中列表字段为空、无 GraphQL errors。
 * 勿在「subgraph not found / 全链路失败后合成空 data」时调用——否则会误报「HTTP OK」。
 */
function logEmptySubgraphListNoErrors(params: {
  chain: Chain
  chainId: number
  protocol: string
  listField: 'pairs' | 'pools'
  subgraphUrl: string
  first: number
  extraDebug?: string
}): void {
  const { chain, chainId, protocol, listField, subgraphUrl, first, extraDebug } = params
  const base = redactSubgraphUrlForLog(subgraphUrl)
  getLogger().warn(
    `Empty subgraph ${listField} (HTTP OK, no GraphQL errors): protocol=${protocol} chain=${chain} chainId=${chainId} first=${first} subgraph=${base}`,
  )
  if (extraDebug) {
    getLogger().debug(extraDebug)
  }
}

/** 子图列表非空但经过 transform/filter 后全部被丢弃（与「子图直接返回空列表」区分） */
function logSubgraphRawDroppedByTransform(params: {
  chain: Chain
  chainId: number
  protocol: string
  listField: 'pairs' | 'pools'
  rawCount: number
  subgraphUrl: string
}): void {
  const { chain, chainId, protocol, listField, rawCount, subgraphUrl } = params
  const base = redactSubgraphUrlForLog(subgraphUrl)
  getLogger().warn(
    `Subgraph returned ${rawCount} ${listField} but all were dropped by transform/filter: protocol=${protocol} chain=${chain} chainId=${chainId} subgraph=${base}`,
  )
}

function isLikelySubgraphTimeout(err: unknown): boolean {
  const m = err instanceof Error ? err.message : String(err)
  return /aborted|timeout|AbortError|ETIMEDOUT|timed out/i.test(m)
}

/** 子图 HTTP 层可重试错误（并行批次下易出现 fetch failed / 连接重置） */
function isRetryableSubgraphFetchError(err: unknown): boolean {
  if (isLikelySubgraphTimeout(err)) return true
  const m = err instanceof Error ? err.message : String(err)
  return /fetch failed|Failed to fetch|ECONNRESET|ECONNREFUSED|ENOTFOUND|ECONNABORTED|socket hang up|network|EAI_AGAIN/i.test(
    m,
  )
}

const SUBGRAPH_TRANSIENT_RETRY_BASE_MS = 750
const SUBGRAPH_TRANSIENT_RETRY_JITTER_MS = 450

async function withTransientSubgraphRetry<T>(chain: Chain, label: string, run: () => Promise<T>): Promise<T> {
  let last: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await run()
    } catch (e) {
      last = e
      if (!isRetryableSubgraphFetchError(e) || attempt === 1) {
        throw e
      }
      const delay =
        SUBGRAPH_TRANSIENT_RETRY_BASE_MS + Math.floor(Math.random() * SUBGRAPH_TRANSIENT_RETRY_JITTER_MS)
      getLogger().debug(
        `Subgraph ${label} transient error for ${chain}, retry in ${delay}ms:\n${formatSubgraphApolloError(e)}`,
      )
      await sleep(delay)
    }
  }
  throw last
}

/** 供测试与脚本：子图 tick 行 → LocalPoolDataSource.ticks */
export function mapSubgraphTicksToLocalTicks(
  rows: SubgraphV3TickRow[],
  poolAddressLower: string,
): NonNullable<LocalPoolDataSource['ticks']> {
  return rows.map((tick, i) => {
    let tickIdx: number | undefined
    if (tick.tickIdx !== undefined && tick.tickIdx !== null) {
      const p = typeof tick.tickIdx === 'number' ? tick.tickIdx : parseInt(String(tick.tickIdx), 10)
      tickIdx = Number.isFinite(p) ? p : undefined
    }
    const tickIdxNum = tickIdx ?? i
    return {
      id: tick.id ?? `v3Tick:${poolAddressLower}:${tickIdxNum}`,
      tickIdx: tickIdx !== undefined ? tickIdx : undefined,
      liquidityGross: tick.liquidityGross != null ? String(tick.liquidityGross) : '0',
      liquidityNet: tick.liquidityNet != null ? String(tick.liquidityNet) : '0',
      price0: tick.price0 != null ? String(tick.price0) : '0',
      price1: tick.price1 != null ? String(tick.price1) : '0',
    }
  })
}

async function fetchV3TicksPaginatedFromSubgraph(
  chainClient: ChainApolloClientInstance,
  poolIdLower: string,
  maxTicks: number,
  pageSize: number,
): Promise<SubgraphV3TickRow[]> {
  const acc: SubgraphV3TickRow[] = []
  let skip = 0
  const size = Math.max(1, Math.min(1000, pageSize))
  const cap = Math.max(1, Math.min(5000, maxTicks))
  while (acc.length < cap) {
    const first = Math.min(size, cap - acc.length)
    const result = await chainClient.query({
      query: GET_POOL_TICKS_QUERY,
      variables: { poolId: poolIdLower, first, skip },
      fetchPolicy: 'network-only',
    })
    const batch = (result.data?.ticks || []) as SubgraphV3TickRow[]
    if (!batch.length) break
    acc.push(...batch)
    skip += batch.length
    if (batch.length < first) break
  }
  return acc
}

/**
 * 为本轮拉取的 V3 池写入 ticks（子图分页）；失败单池跳过。
 */
async function enrichV3PoolsWithTicksFromSubgraph(
  pools: LocalPool[],
  config: Config,
  chainClient: ChainApolloClientInstance,
): Promise<void> {
  const v3ticks = { ...DEFAULT_CONFIG.v3Ticks, ...config.v3Ticks }
  if (!v3ticks || v3ticks.enabled === false) {
    return
  }

  const maxTicks = Math.min(5000, Math.max(1, v3ticks.maxTicksPerPool ?? 500))
  const pageSize = Math.min(1000, Math.max(1, v3ticks.pageSize ?? 250))
  const delayMs = Math.max(0, v3ticks.delayMsBetweenPools ?? 200)

  let tickSubgraphQueries = 0
  let tickSkipCount = 0
  let tickSkipReasonSample = ''
  for (const pool of pools) {
    if (pool.protocolVersion !== 'V3') continue
    const addr = pool.address?.toLowerCase().trim()
    if (!addr || !/^0x[a-f0-9]{40}$/.test(addr)) continue
    if (v3ticks.skipIfTicksPresent && Array.isArray(pool.ticks) && pool.ticks.length > 0) {
      continue
    }
    try {
      if (tickSubgraphQueries > 0 && delayMs > 0) {
        await sleep(delayMs)
      }
      tickSubgraphQueries++
      const rows = await fetchV3TicksPaginatedFromSubgraph(chainClient, addr, maxTicks, pageSize)
      if (rows.length > 0) {
        pool.ticks = mapSubgraphTicksToLocalTicks(rows, addr)
        pool.updatedAt = getCurrentUnixTimestamp()
        getLogger().debug(`v3Ticks: wrote ${pool.ticks.length} ticks for ${pool.chain} ${addr.slice(0, 10)}…`)
      }
    } catch (err) {
      tickSkipCount++
      if (!tickSkipReasonSample) {
        tickSkipReasonSample = err instanceof Error ? err.message : String(err)
      }
    }
  }
  if (tickSkipCount > 0) {
    const chainLabel = pools.find((p) => p.protocolVersion === 'V3')?.chain ?? pools[0]?.chain ?? '?'
    getLogger().debug(
      `v3Ticks: skipped ${tickSkipCount} pool(s) on ${chainLabel} (e.g. ${truncateForLog(tickSkipReasonSample, 160)})`,
    )
  }
}

/**
 * V2 subgraph probe: factories + bundles (lightweight). Polygon uses maticPriceUSD, others use ethPriceUSD.
 * Falls back to uniswapFactories when subgraph exposes uniswapFactories instead of factories.
 * For Base: Uni V2 Base uses uniswapFactories + launchedTokens schema (no bundles).
 */
async function probeV2Subgraph(
  chainClient: ReturnType<typeof createChainApolloClient>,
  chain: Chain
): Promise<boolean> {
  // Base V2 (Uni V2 Base): uniswapFactories + launchedTokens schema
  if (chain === 'BASE') {
    try {
      await chainClient.query({
        query: GET_V2_UNI_BASE_FACTORIES_AND_LAUNCHED_TOKENS_QUERY,
        variables: { firstFactories: 1, firstLaunchedTokens: 1 },
        fetchPolicy: 'network-only',
      })
      return true
    } catch {
      return false
    }
  }

  const factoriesQuery = chain === 'POLYGON'
    ? GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY
    : GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY
  const uniswapFactoriesQuery = chain === 'POLYGON'
    ? GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY
    : GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY
  try {
    await chainClient.query({
      query: factoriesQuery,
      variables: { first: 1 },
      fetchPolicy: 'network-only',
    })
    return true
  } catch {
    try {
      await chainClient.query({
        query: uniswapFactoriesQuery,
        variables: { first: 1 },
        fetchPolicy: 'network-only',
      })
      return true
    } catch {
      return false
    }
  }
}

/** V3 subgraph probe: factories + bundles. */
async function probeV3Subgraph(chainClient: ReturnType<typeof createChainApolloClient>): Promise<boolean> {
  try {
    await chainClient.query({
      query: GET_V3_FACTORIES_AND_BUNDLES_ETH_QUERY,
      variables: { first: 1 },
      fetchPolicy: 'network-only',
    })
    return true
  } catch {
    return false
  }
}

/** V4 subgraph probe: poolManagers + bundles. */
async function probeV4Subgraph(chainClient: ReturnType<typeof createChainApolloClient>): Promise<boolean> {
  try {
    await chainClient.query({
      query: GET_V4_POOL_MANAGERS_AND_BUNDLES_ETH_QUERY,
      variables: { first: 1 },
      fetchPolicy: 'network-only',
    })
    return true
  } catch {
    return false
  }
}

/**
 * Fetch pools for a chain and protocol version
 */
async function fetchPoolsForChain(
  chain: Chain,
  protocolVersion: ProtocolVersionStr,
  poolsPerChain: number,
  subgraphQueryTimeoutMs: number,
): Promise<FetchPoolsForChainResult> {
  try {
    const chainId = getChainId(chain)
    // Map protocol version string to ProtocolVersion enum
    const protocolVersionEnum: ProtocolVersion =
      protocolVersion === 'V2' ? ProtocolVersion.V2 :
      protocolVersion === 'V3' ? ProtocolVersion.V3 :
      ProtocolVersion.V4
    const chainClient = createChainApolloClient(chain, protocolVersionEnum, {
      queryTimeout: subgraphQueryTimeoutMs,
    })

    let pools: LocalPool[] = []

    if (protocolVersion === 'V2') {
      const probeOk = await probeV2Subgraph(chainClient, chain)
      if (!probeOk) {
        getLogger().debug(`V2 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping pairs fetch`)
        return { pools: [], pruneChainProtocolIfEmpty: false }
      }

      let result: Awaited<ReturnType<typeof chainClient.query>>
      let usedSimpleQuery = false
      let hadListQueryWarnFailure = false
      /** 顶池列表 query 曾成功 resolve（与 catch 里合成空 data 区分） */
      let listQueryResolvedSuccessfully = false

      try {
        result = await chainClient.query({
          query: GET_TOP_V2_PAIRS_QUERY,
          variables: {
            first: poolsPerChain * 2, // Fetch more for filtering
            skip: 0,
          },
          ...SUBGRAPH_LIST_QUERY_OPTIONS,
        })
        listQueryResolvedSuccessfully = true
      } catch (error) {
        const errorDetail = formatSubgraphApolloError(error)
        const matchMsg = joinApolloErrorMessagesForMatch(error)
        if (isSubgraphNotFoundOrNoAllocationsMessage(matchMsg)) {
          getLogger().debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorDetail}`)
          result = { data: { pairs: [] } } as Awaited<ReturnType<typeof chainClient.query>>
        } else if (isLikelyPriceUsdOrMissingFieldGraphQLError(error)) {
          getLogger().debug(
            `Subgraph for ${chain} ${protocolVersion} doesn't support priceUSD field, trying simplified query`,
          )
          try {
            result = await chainClient.query({
              query: GET_TOP_V2_PAIRS_SIMPLE_QUERY,
              variables: {
                first: poolsPerChain * 2,
                skip: 0,
              },
              ...SUBGRAPH_LIST_QUERY_OPTIONS,
            })
            usedSimpleQuery = true
            listQueryResolvedSuccessfully = true
          } catch (retryError) {
            hadListQueryWarnFailure = true
            getLogger().warn(
              `Failed to fetch ${protocolVersion} pairs for ${chain} even with simplified query:\n${formatSubgraphApolloError(retryError)}`,
            )
            result = { data: { pairs: [] } } as Awaited<ReturnType<typeof chainClient.query>>
          }
        } else {
          getLogger().debug(`Error fetching ${protocolVersion} pairs for ${chain}:\n${errorDetail}`)
          hadListQueryWarnFailure = true
          result = { data: { pairs: [] } } as Awaited<ReturnType<typeof chainClient.query>>
        }
      }

      const pairs = (result.data as { pairs?: unknown[] } | undefined)?.pairs ?? []
      if (pairs.length === 0 && listQueryResolvedSuccessfully && !hadListQueryWarnFailure && !result.errors?.length) {
        logEmptySubgraphListNoErrors({
          chain,
          chainId,
          protocol: protocolVersion,
          listField: 'pairs',
          subgraphUrl: getSubgraphUrlForProtocol(chain, protocolVersionEnum),
          first: poolsPerChain * 2,
          extraDebug: `usedSimpleQuery=${usedSimpleQuery}`,
        })
      } else if (pairs.length > 0 && usedSimpleQuery) {
        getLogger().debug(`Successfully fetched ${pairs.length} ${protocolVersion} pairs for ${chain} using simplified query`)
      }
      const pairsSlice = pairs.slice(0, poolsPerChain)
      pools = pairsSlice
        .map((pair: any) => transformV2Pair(pair, chain, chainId))
        .filter((pool: LocalPool | null): pool is LocalPool => pool !== null)
      if (pairsSlice.length > 0 && pools.length === 0) {
        logSubgraphRawDroppedByTransform({
          chain,
          chainId,
          protocol: protocolVersion,
          listField: 'pairs',
          rawCount: pairsSlice.length,
          subgraphUrl: getSubgraphUrlForProtocol(chain, protocolVersionEnum),
        })
      }
      const subgraphListHadErrors = !!(result.errors && result.errors.length > 0)
      const rawListEmpty = pairs.length === 0
      const pruneChainProtocolIfEmpty =
        pools.length === 0 &&
        rawListEmpty &&
        !hadListQueryWarnFailure &&
        !subgraphListHadErrors
      getLogger().debug(`Fetched ${pools.length} ${protocolVersion} pools for ${chain} (chainId: ${chainId})`)
      return { pools, pruneChainProtocolIfEmpty }
    } else if (protocolVersion === 'V3') {
      const probeOk = await probeV3Subgraph(chainClient)
      if (!probeOk) {
        getLogger().debug(`V3 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping pools fetch`)
        return { pools: [], pruneChainProtocolIfEmpty: false }
      }

      let result: Awaited<ReturnType<typeof chainClient.query>>
      let usedSimpleQuery = false
      let hadListQueryWarnFailure = false
      let listQueryResolvedSuccessfully = false

      try {
        result = await chainClient.query({
          query: GET_TOP_POOLS_QUERY,
          variables: {
            first: poolsPerChain * 2,
            skip: 0,
          },
          ...SUBGRAPH_LIST_QUERY_OPTIONS,
        })
        listQueryResolvedSuccessfully = true
      } catch (error) {
        const errorDetail = formatSubgraphApolloError(error)
        const matchMsg = joinApolloErrorMessagesForMatch(error)
        if (isSubgraphNotFoundOrNoAllocationsMessage(matchMsg)) {
          getLogger().debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorDetail}`)
          result = { data: { pools: [] } } as Awaited<ReturnType<typeof chainClient.query>>
        } else if (isLikelyPriceUsdOrMissingFieldGraphQLError(error)) {
          getLogger().debug(
            `Subgraph for ${chain} ${protocolVersion} doesn't support priceUSD field, trying simplified query`,
          )
          try {
            result = await chainClient.query({
              query: GET_TOP_POOLS_SIMPLE_QUERY,
              variables: {
                first: poolsPerChain * 2,
                skip: 0,
              },
              ...SUBGRAPH_LIST_QUERY_OPTIONS,
            })
            usedSimpleQuery = true
            listQueryResolvedSuccessfully = true
          } catch (retryError) {
            hadListQueryWarnFailure = true
            getLogger().warn(
              `Failed to fetch ${protocolVersion} pools for ${chain} even with simplified query:\n${formatSubgraphApolloError(retryError)}`,
            )
            result = { data: { pools: [] } } as Awaited<ReturnType<typeof chainClient.query>>
          }
        } else {
          getLogger().debug(`Error fetching ${protocolVersion} pools for ${chain}:\n${errorDetail}`)
          hadListQueryWarnFailure = true
          result = { data: { pools: [] } } as Awaited<ReturnType<typeof chainClient.query>>
        }
      }

      const v3Pools = (result.data as { pools?: unknown[] } | undefined)?.pools ?? []
      if (v3Pools.length === 0 && listQueryResolvedSuccessfully && !hadListQueryWarnFailure && !result.errors?.length) {
        logEmptySubgraphListNoErrors({
          chain,
          chainId,
          protocol: protocolVersion,
          listField: 'pools',
          subgraphUrl: getSubgraphUrlForProtocol(chain, protocolVersionEnum),
          first: poolsPerChain * 2,
          extraDebug: `usedSimpleQuery=${usedSimpleQuery}`,
        })
      } else if (v3Pools.length > 0 && usedSimpleQuery) {
        getLogger().debug(`Successfully fetched ${v3Pools.length} ${protocolVersion} pools for ${chain} using simplified query`)
      }
      const v3Slice = v3Pools.slice(0, poolsPerChain)
      pools = v3Slice
        .map((pool: any) => transformV3Pool(pool, chain, chainId))
        .filter((pool: LocalPool | null): pool is LocalPool => pool !== null)
      if (v3Slice.length > 0 && pools.length === 0) {
        logSubgraphRawDroppedByTransform({
          chain,
          chainId,
          protocol: protocolVersion,
          listField: 'pools',
          rawCount: v3Slice.length,
          subgraphUrl: getSubgraphUrlForProtocol(chain, protocolVersionEnum),
        })
      }
      const subgraphListHadErrorsV3 = !!(result.errors && result.errors.length > 0)
      const rawListEmptyV3 = v3Pools.length === 0
      const pruneChainProtocolIfEmptyV3 =
        pools.length === 0 &&
        rawListEmptyV3 &&
        !hadListQueryWarnFailure &&
        !subgraphListHadErrorsV3
      getLogger().debug(`Fetched ${pools.length} ${protocolVersion} pools for ${chain} (chainId: ${chainId})`)
      return { pools, pruneChainProtocolIfEmpty: pruneChainProtocolIfEmptyV3 }
    } else if (protocolVersion === 'V4') {
      const probeOk = await probeV4Subgraph(chainClient)
      if (!probeOk) {
        getLogger().debug(`V4 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping pools fetch`)
        return { pools: [], pruneChainProtocolIfEmpty: false }
      }

      /** V4 顶池列表：限制 first 降低 gateway 耗时（最终仍 slice 到 poolsPerChain） */
      const v4ListFirst = Math.max(10, Math.min(poolsPerChain * 2, 100))

      let result: Awaited<ReturnType<typeof chainClient.query>>
      let usedSimpleQuery = false
      const v4SmallFirst = Math.max(10, Math.min(60, poolsPerChain))
      let v4LastQueryFirst = v4ListFirst
      let hadListQueryWarnFailure = false
      let listQueryResolvedSuccessfully = false

      try {
        result = await withTransientSubgraphRetry(chain, 'V4 full', () =>
          chainClient.query({
            query: GET_TOP_V4_POOLS_QUERY,
            variables: {
              first: v4ListFirst,
              skip: 0,
            },
            ...SUBGRAPH_LIST_QUERY_OPTIONS,
          }),
        )
        v4LastQueryFirst = v4ListFirst
        listQueryResolvedSuccessfully = true
      } catch (error) {
        const errorDetail = formatSubgraphApolloError(error)
        const matchMsg = joinApolloErrorMessagesForMatch(error)
        if (isSubgraphNotFoundOrNoAllocationsMessage(matchMsg)) {
          getLogger().debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorDetail}`)
          result = { data: { pools: [] } } as Awaited<ReturnType<typeof chainClient.query>>
        } else {
          if (/bad indexers/i.test(matchMsg)) {
            getLogger().debug(
              `GraphQL indexer issue for ${protocolVersion} on ${chain} (chainId: ${chainId}): ${matchMsg}`,
            )
          }
          getLogger().debug(
            `V4 full query failed for ${chain} after transient retries:\n${errorDetail}\nTrying simplified query.`,
          )
          try {
            result = await withTransientSubgraphRetry(chain, 'V4 simplified (full-failed)', () =>
              chainClient.query({
                query: GET_TOP_V4_POOLS_SIMPLE_QUERY,
                variables: { first: v4ListFirst, skip: 0 },
                ...SUBGRAPH_LIST_QUERY_OPTIONS,
              }),
            )
            usedSimpleQuery = true
            v4LastQueryFirst = v4ListFirst
            listQueryResolvedSuccessfully = true
          } catch (e2) {
            try {
              getLogger().debug(
                `V4 simplified first=${v4ListFirst} failed for ${chain}, trying first=${v4SmallFirst}:\n${formatSubgraphApolloError(e2)}`,
              )
              result = await withTransientSubgraphRetry(chain, 'V4 simplified small (full-failed)', () =>
                chainClient.query({
                  query: GET_TOP_V4_POOLS_SIMPLE_QUERY,
                  variables: { first: v4SmallFirst, skip: 0 },
                  ...SUBGRAPH_LIST_QUERY_OPTIONS,
                }),
              )
              usedSimpleQuery = true
              v4LastQueryFirst = v4SmallFirst
              listQueryResolvedSuccessfully = true
            } catch (e3) {
              hadListQueryWarnFailure = true
              getLogger().warn(
                `Failed to fetch ${protocolVersion} pools for ${chain} after full→simplified→small retries:\n${formatSubgraphApolloError(e3)}`,
              )
              result = { data: { pools: [] } } as Awaited<ReturnType<typeof chainClient.query>>
            }
          }
        }
      }

      const v4Pools = (result.data as { pools?: unknown[] } | undefined)?.pools ?? []
      if (v4Pools.length === 0 && listQueryResolvedSuccessfully && !hadListQueryWarnFailure && !result.errors?.length) {
        logEmptySubgraphListNoErrors({
          chain,
          chainId,
          protocol: protocolVersion,
          listField: 'pools',
          subgraphUrl: getSubgraphUrlForProtocol(chain, protocolVersionEnum),
          first: v4LastQueryFirst,
          extraDebug: `usedSimpleQuery=${usedSimpleQuery} v4ListFirst=${v4ListFirst} v4SmallFirst=${v4SmallFirst}`,
        })
      } else if (v4Pools.length > 0 && usedSimpleQuery) {
        getLogger().debug(`Successfully fetched ${v4Pools.length} ${protocolVersion} pools for ${chain} using simplified query`)
      }
      const v4Slice = v4Pools.slice(0, poolsPerChain)
      pools = v4Slice
        .map((pool: any) => transformV4Pool(pool, chain, chainId))
        .filter((pool: LocalPool | null): pool is LocalPool => pool !== null)
      if (v4Slice.length > 0 && pools.length === 0) {
        logSubgraphRawDroppedByTransform({
          chain,
          chainId,
          protocol: protocolVersion,
          listField: 'pools',
          rawCount: v4Slice.length,
          subgraphUrl: getSubgraphUrlForProtocol(chain, protocolVersionEnum),
        })
      }
      const subgraphListHadErrorsV4 = !!(result.errors && result.errors.length > 0)
      const rawListEmptyV4 = v4Pools.length === 0
      const pruneChainProtocolIfEmptyV4 =
        pools.length === 0 &&
        rawListEmptyV4 &&
        !hadListQueryWarnFailure &&
        !subgraphListHadErrorsV4
      getLogger().debug(`Fetched ${pools.length} ${protocolVersion} pools for ${chain} (chainId: ${chainId})`)
      return { pools, pruneChainProtocolIfEmpty: pruneChainProtocolIfEmptyV4 }
    }

    getLogger().debug(`Fetched ${pools.length} ${protocolVersion} pools for ${chain} (chainId: ${chainId})`)
    return { pools, pruneChainProtocolIfEmpty: false }
  } catch (error) {
    const errorStack = error instanceof Error ? error.stack : undefined
    getLogger().warn(
      `Error fetching ${protocolVersion} pools for ${chain}:\n${formatSubgraphApolloError(error)}`,
    )
    if (errorStack && getLogger().debug) {
      getLogger().debug(`Stack trace: ${errorStack}`)
    }
    return { pools: [], pruneChainProtocolIfEmpty: false }
  }
}

/**
 * Merge generated pools into unifiedDataSource.json pools array（仅当 config.mergeIntoUnifiedDataSource === true）。
 */
function mergePoolsIntoUnifiedDataSource(localPools: LocalPool[], config: Config): void {
  if (config.mergeIntoUnifiedDataSource === false) {
    return
  }
  if (!fs.existsSync(UNIFIED_DATA_SOURCE_PATH)) {
    getLogger().warn(`unifiedDataSource.json not found at ${UNIFIED_DATA_SOURCE_PATH}, skip merge`)
    return
  }
  try {
    const content = fs.readFileSync(UNIFIED_DATA_SOURCE_PATH, 'utf-8')
    const data = JSON.parse(content) as { pools?: LocalPool[]; [key: string]: unknown }
    const existingPools: LocalPool[] = Array.isArray(data.pools) ? data.pools : []
    const existingKeys = new Set(existingPools.map((p: LocalPool) => `${p.chain}:${p.id}`))
    let added = 0
    for (const pool of localPools) {
      const key = `${pool.chain}:${pool.id}`
      if (!existingKeys.has(key)) {
        existingPools.push(pool)
        existingKeys.add(key)
        added++
      }
    }
    data.pools = existingPools
    fs.writeFileSync(UNIFIED_DATA_SOURCE_PATH, JSON.stringify(data, null, 2), 'utf-8')
    getLogger().info(`Merged ${added} new pools into unifiedDataSource.json (total pools: ${existingPools.length})`)
  } catch (error) {
    getLogger().error(`Failed to merge pools into unifiedDataSource.json: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * Main function to generate local pools data
 */
async function generateLocalPoolsData(): Promise<void> {
  const config = loadConfig()
  const listSubgraphTimeoutMs = resolveSubgraphListQueryTimeoutMs(config)
  getLogger().info('Starting local pools data generation...')
  getLogger().info(
    `Configuration: batchSize=${config.batchSize}, delay=${config.delayBetweenBatches}ms, poolsPerChain=${config.poolsPerChain}, subgraphListTimeoutMs=${listSubgraphTimeoutMs}`,
  )

  // Load existing data if incremental update is enabled
  const existingPools = config.incrementalUpdate ? loadExistingData() : []
  // In incremental mode, start with existing pools; otherwise start fresh
  const localPools: LocalPool[] = config.incrementalUpdate ? [...existingPools] : []

  // 默认：与前端 Universe 一致的主网 + 测试网（含 ASTROCHAIN_SEPOLIA 等）；可选拉满 VALID_CHAINS
  const includeTestnets = config.includeTestnets !== false
  const allChains: Chain[] =
    config.useAllValidChains === true
      ? ([...VALID_CHAINS] as Chain[]).filter((chain) => chain !== 'SOLANA' && chain !== 'UNKNOWN_CHAIN')
      : getChainsForLocalPoolGeneration(includeTestnets)

  // Filter chains based on config
  const enabledChains = allChains.filter((chain) => {
    if (!config.chains) {
      return true
    }

    const chainConfig = config.chains[chain] || config.chains[String(getChainId(chain))]
    if (chainConfig === false) {
      return false
    }
    if (typeof chainConfig === 'object' && chainConfig.enabled === false) {
      return false
    }
    return true
  })

  // Sort chains by priority if config is provided
  const sortedChains = enabledChains.sort((a, b) => {
    if (!config.chains) {
      return 0
    }

    const configA = config.chains[a] || config.chains[String(getChainId(a))]
    const configB = config.chains[b] || config.chains[String(getChainId(b))]

    const priorityA = typeof configA === 'object' && configA.priority !== undefined ? configA.priority : 999
    const priorityB = typeof configB === 'object' && configB.priority !== undefined ? configB.priority : 999

    return priorityA - priorityB
  })

  getLogger().info(`Processing ${sortedChains.length} chains: ${sortedChains.join(', ')}`)
  getLogger().info(
    `Chain universe: ${config.useAllValidChains ? 'useAllValidChains (VALID_CHAINS − Solana/Unknown)' : `getChainsForLocalPoolGeneration(includeTestnets=${includeTestnets})`}`
  )

  // Get protocol versions to fetch
  const protocolVersions: Array<'V2' | 'V3' | 'V4'> = []
  if (config.protocolVersions?.V2 !== false) {
    protocolVersions.push('V2')
  }
  if (config.protocolVersions?.V3 !== false) {
    protocolVersions.push('V3')
  }
  if (config.protocolVersions?.V4 !== false) {
    protocolVersions.push('V4')
  }

  getLogger().info(`Fetching pools for protocol versions: ${protocolVersions.join(', ')}`)

  // Calculate total tasks
  const totalTasks = sortedChains.length * protocolVersions.length

  // Initialize progress bar
  type ProgressBar = {
    start: (total: number, startValue: number, payload: { chain: string; version: string }) => void
    update: (value: number, payload: { chain: string; version: string }) => void
    stop: () => void
  }
  let progressBar: ProgressBar | null = null
  if (config.progressBar && cliProgress) {
    progressBar = new cliProgress.SingleBar({
      format: 'Progress |{bar}| {percentage}% | {value}/{total} tasks | ETA: {eta}s | {chain} {version}',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
      hideCursor: true,
    }) as ProgressBar
    progressBar.start(totalTasks, 0, { chain: 'Starting...', version: '' })
  }

  let processedCount = 0
  let updatedCount = 0
  let skippedCount = 0
  let errorCount = 0
  let prunedPoolsCount = 0

  // Process chains in batches
  for (let i = 0; i < sortedChains.length; i += config.batchSize) {
    const batch = sortedChains.slice(i, i + config.batchSize)
    const batchNumber = Math.floor(i / config.batchSize) + 1
    const totalBatches = Math.ceil(sortedChains.length / config.batchSize)

    if (!config.progressBar || !progressBar) {
      getLogger().info(`Processing batch ${batchNumber}/${totalBatches} (${batch.length} chains)`)
    }

    // 批次内必须串行：共享 `localPools`（push / cap / replace）若并行会在 await 边界交错写入，产生竞态与损坏。
    for (const chain of batch) {
      const chainId = getChainId(chain)

      for (const version of protocolVersions) {
        try {
          // Fetch pools for this chain and version
          const { pools, pruneChainProtocolIfEmpty } = await fetchPoolsForChain(
            chain,
            version,
            config.poolsPerChain,
            listSubgraphTimeoutMs,
          )

          if (
            config.incrementalUpdate &&
            config.pruneChainProtocolOnEmptyFetch !== false &&
            pruneChainProtocolIfEmpty &&
            pools.length === 0
          ) {
            const removed = removeLocalPoolsForChainProtocol(localPools, chain, chainId, version)
            if (removed > 0) {
              prunedPoolsCount += removed
              getLogger().info(
                `Pruned ${removed} stale ${version} pool(s) for ${chain} (chainId: ${chainId}): authoritative empty subgraph list`,
              )
            }
          }

          // Filter pools that need update (incremental mode)
          const poolsToAdd = config.incrementalUpdate
            ? pools.filter((pool) => needsUpdate(existingPools, pool.id, chain, chainId))
            : pools

          // V3：仅对本轮要写入的池子分页拉取 ticks 并挂到 pool.ticks（随后写入 localPools.json）
          if (version === 'V3' && poolsToAdd.length > 0) {
            const v3ticksMerged = { ...DEFAULT_CONFIG.v3Ticks, ...config.v3Ticks }
            if (v3ticksMerged.enabled !== false) {
              const ticksTimeout = resolveV3TicksQueryTimeoutMs(config)
              const v3Client = createChainApolloClient(chain, ProtocolVersion.V3, {
                queryTimeout: ticksTimeout,
              })
              await enrichV3PoolsWithTicksFromSubgraph(poolsToAdd, config, v3Client)
            }
          }

          // Update or add pools
          for (const pool of poolsToAdd) {
            if (config.incrementalUpdate) {
              // Remove existing pool if it exists
              const existingIndex = localPools.findIndex(
                (p) => p.id === pool.id && p.chain === chain && p.chainId === chainId && p.protocolVersion === version
              )
              if (existingIndex >= 0) {
                localPools[existingIndex] = pool
                updatedCount++
              } else {
                localPools.push(pool)
                updatedCount++
              }
            } else {
              localPools.push(pool)
              updatedCount++
            }
          }

          const capped = capLocalPoolsForChainProtocol(
            localPools,
            chain,
            chainId,
            version,
            config.poolsPerChain,
          )
          if (capped > 0) {
            getLogger().debug(
              `Capped ${version} pools for ${chain} (chainId: ${chainId}) to ${config.poolsPerChain} (dropped ${capped} lowest-TVL row(s))`,
            )
          }

          skippedCount += pools.length - poolsToAdd.length
          processedCount++

          // Update progress bar
          if (config.progressBar && progressBar) {
            progressBar.update(processedCount, { chain, version })
          }
        } catch (error) {
          errorCount++
          getLogger().warn(`Error processing ${chain} ${version}: ${error instanceof Error ? error.message : String(error)}`)
          processedCount++

          if (config.progressBar && progressBar) {
            progressBar.update(processedCount, { chain, version: `Error: ${version}` })
          }
        }
      }
    }

    // Delay between batches to avoid rate limiting
    if (i + config.batchSize < sortedChains.length) {
      await new Promise((resolve) => setTimeout(resolve, config.delayBetweenBatches))
    }
  }

  // Stop progress bar
  if (config.progressBar && progressBar) {
    progressBar.stop()
  }

  // Save local pools data to file
  try {
    const dir = path.dirname(LOCAL_POOLS_PATH)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
      getLogger().debug(`Created directory: ${dir}`)
    }

    fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(localPools, null, 2), 'utf-8')
    getLogger().info(`Successfully saved ${localPools.length} pools to ${LOCAL_POOLS_PATH}`)

    // 可选：合并进 unifiedDataSource.json（默认关闭；池数据以 localPools.json 为准）
    mergePoolsIntoUnifiedDataSource(localPools, config)

    // Calculate and log statistics
    const chainStats: Record<string, { V2: number; V3: number; V4: number; total: number }> = {}
    for (const pool of localPools) {
      const chainKey = pool.chain
      if (!chainStats[chainKey]) {
        chainStats[chainKey] = { V2: 0, V3: 0, V4: 0, total: 0 }
      }
      chainStats[chainKey][pool.protocolVersion]++
      chainStats[chainKey].total++
    }

    // Calculate chains with no data
    const chainsWithData = new Set(Object.keys(chainStats))
    const chainsWithNoData = sortedChains.filter(chain => !chainsWithData.has(chain))

    getLogger().info('\n=== Statistics ===')
    getLogger().info(`Total pools: ${localPools.length}`)
    getLogger().info(`Updated: ${updatedCount}`)
    getLogger().info(`Skipped: ${skippedCount}`)
    getLogger().info(`Pruned (authoritative empty fetch): ${prunedPoolsCount}`)
    getLogger().info(`Errors: ${errorCount}`)
    getLogger().info('\nBy chain:')
    for (const [chain, stats] of Object.entries(chainStats)) {
      getLogger().info(`  ${chain}: ${stats.total} pools (V2: ${stats.V2}, V3: ${stats.V3}, V4: ${stats.V4})`)
    }
    if (chainsWithNoData.length > 0) {
      getLogger().info(`\n⚠️  Chains with no data (${chainsWithNoData.length}): ${chainsWithNoData.join(', ')}`)
      getLogger().info('   This usually means:')
      getLogger().info('   1. Subgraph URL not configured for these chains (check environment variables)')
      getLogger().info('   2. Subgraph may not have data for these chains')
      getLogger().info('   3. Query failed silently (check logs above for errors)')
    }
    getLogger().info('==================\n')
  } catch (error) {
    getLogger().error(`Error saving local pools data: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  getLogger().info('Local pools data generation completed!')
}

// Run the script if executed directly
if (import.meta.url === pathToFileURL(process.argv[1]).href || import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  generateLocalPoolsData()
    .then(() => {
      process.exit(0)
    })
    .catch((error) => {
      getLogger().error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}

