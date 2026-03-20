/**
 * Script to generate local pools data from subgraph
 *
 * This script fetches pool data (V2 pairs, V3 pools, V4 pools) from subgraph for configured chains
 * and saves to localPools.json (multi-chain single file). Default chain set = frontend Universe
 * (getChainsForLocalPoolGeneration: mainnets + optional testnets); useAllValidChains uses every
 * VALID_CHAINS entry except Solana/UnknownChain (e.g. includes Goerli if enabled in config).
 *
 * Features:
 * - Progress bar display
 * - Incremental updates (only updates missing data)
 * - Configurable batch size, delays, and other settings
 * - Supports V2, V3, and V4 protocol versions
 * - Multi-chain support
 * - V3/V4：子图若返回 sqrtPrice（及 liquidity），会写入本地池；并调用 normalizeLocalPoolV3V4TickInPlace
 *   统一 tick 与 sqrt（v3-sdk PRICE_BOUNDS）。GET_TOP_POOLS_SIMPLE 无 sqrt 时仍可由 TVL/价格推导 tick。
 *
 * Usage:
 *   npm run generate-local-pools
 *   or
 *   tsx server/src/scripts/generateLocalPoolsData.ts
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { createChainApolloClient, getChainId } from '../graphql/client.js'
import type { Maybe, Nullable } from '../constants/chainAddresses.js'
import { VALID_CHAINS, getChainsForLocalPoolGeneration } from '../constants/chainAddresses.js'
import {
  GET_TOP_V2_PAIRS_QUERY,
  GET_TOP_V2_PAIRS_SIMPLE_QUERY,
  GET_TOP_POOLS_QUERY,
  GET_TOP_POOLS_SIMPLE_QUERY,
  GET_TOP_V4_POOLS_QUERY,
  GET_TOP_V4_POOLS_SIMPLE_QUERY,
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
import logger from '../utils/logger.js'
import { isNativeTokenAddress, getNativeAddress } from '../graphql/utils/validation.js'
import { normalizeTimestampToUnix } from '../services/time-helpers/index.js'
import { cleanFeeTier } from '../graphql/utils/cleanup.js'
import { sanitizeAddress } from '../graphql/utils/validation.js'
import { getBackendWebDir, getBackendScriptsDir } from '../utils/runtimePaths.js'
import { normalizeLocalPoolV3V4TickInPlace } from '../services/quoteService.calculations.js'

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
  progressBar: boolean
  /** 是否将生成的池子合并进 unifiedDataSource.json 的 pools 数组（报价服务优先读该文件） */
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
  chains?: Record<string, boolean | { enabled: boolean; priority?: number }>
  protocolVersions?: {
    V2?: boolean
    V3?: boolean
    V4?: boolean
  }
}

const DEFAULT_CONFIG: Config = {
  batchSize: 5,
  delayBetweenBatches: 2000,
  poolsPerChain: 100,
  incrementalUpdate: true,
  progressBar: true,
  mergeIntoUnifiedDataSource: true,
  includeTestnets: true,
  useAllValidChains: false,
  protocolVersions: {
    V2: true,
    V3: true,
    V4: true,
  },
}

/**
 * Use LocalPoolDataSource type directly instead of defining a separate interface
 * This ensures type consistency with the actual data structure
 */
type LocalPool = LocalPoolDataSource

/** 子图 pool 上的 sqrtPrice / liquidity 拷入 LocalPool（字符串），供 tick 规范化与报价使用 */
function assignV3V4SqrtLiquidityFromSubgraph(subgraphPool: any, target: LocalPoolDataSource): void {
  if (subgraphPool.sqrtPrice != null && String(subgraphPool.sqrtPrice).trim() !== '') {
    target.sqrtPrice = String(subgraphPool.sqrtPrice)
  }
  if (subgraphPool.liquidity != null && String(subgraphPool.liquidity).trim() !== '') {
    target.liquidity = String(subgraphPool.liquidity)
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
      return { ...DEFAULT_CONFIG, ...fileConfig }
    }
  } catch (error) {
    logger.warn(`Failed to load config from ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}, using defaults`)
  }
  return DEFAULT_CONFIG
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
    logger.warn(`Failed to load existing data from ${LOCAL_POOLS_PATH}: ${error instanceof Error ? error.message : String(error)}`)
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
    logger.warn(`Invalid V4 pool address format: ${address} (expected 64 chars, got ${trimmed.length})`)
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
        logger.debug(`Fixed truncated pool address: ${address} -> ${padded}`)
        return padded
      }
    }
  }

  logger.warn(`Invalid pool address format: ${address} (poolId: ${poolId}, protocolVersion: ${protocolVersion || 'unknown'})`)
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
    logger.warn(`Skipping V2 pair with invalid address: ${pair.id} (chain: ${chain})`)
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
    logger.warn(`Skipping V3 pool with invalid address: ${pool.id} (chain: ${chain})`)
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
  }

  // Clean feeTier to ensure it's a valid integer in basis points
  const feeTier = cleanFeeTier(pool.feeTier)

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
    token0Price: pool.token0.priceUSD ? parseFloat(String(pool.token0.priceUSD)) : undefined,
    token1Price: pool.token1.priceUSD ? parseFloat(String(pool.token1.priceUSD)) : undefined,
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
    logger.warn(`Skipping V4 pool with invalid address: ${pool.id} (chain: ${chain})`)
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
  }

  // Clean feeTier to ensure it's a valid integer in basis points
  const feeTier = cleanFeeTier(pool.feeTier)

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
    token0Price: pool.token0.priceUSD ? parseFloat(String(pool.token0.priceUSD)) : undefined,
    token1Price: pool.token1.priceUSD ? parseFloat(String(pool.token1.priceUSD)) : undefined,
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
  protocolVersion: 'V2' | 'V3' | 'V4',
  poolsPerChain: number
): Promise<LocalPool[]> {
  try {
    const chainId = getChainId(chain)
    // Map protocol version string to ProtocolVersion enum
    const protocolVersionEnum: ProtocolVersion =
      protocolVersion === 'V2' ? ProtocolVersion.V2 :
      protocolVersion === 'V3' ? ProtocolVersion.V3 :
      ProtocolVersion.V4
    const chainClient = createChainApolloClient(chain, protocolVersionEnum)

    let pools: LocalPool[] = []

    if (protocolVersion === 'V2') {
      const probeOk = await probeV2Subgraph(chainClient, chain)
      if (!probeOk) {
        logger.debug(`V2 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping pairs fetch`)
        return []
      }

      let result
      let usedSimpleQuery = false

      try {
        result = await chainClient.query({
          query: GET_TOP_V2_PAIRS_QUERY,
          variables: {
            first: poolsPerChain * 2, // Fetch more for filtering
            skip: 0,
          },
          fetchPolicy: 'network-only',
        })
      } catch (error) {
        // Log the error for debugging, but continue with empty result
        const errorMessage = error instanceof Error ? error.message : String(error)
        if (errorMessage.includes('subgraph not found') || errorMessage.includes('no allocations')) {
          logger.debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorMessage}`)
        } else {
          logger.debug(`Error fetching ${protocolVersion} pairs for ${chain}: ${errorMessage}`)
        }
        result = { data: { pairs: [] }, errors: [] }
      }

      // Check for GraphQL errors (e.g., priceUSD field not supported)
      if (result.errors && result.errors.length > 0) {
        const errorMessage = result.errors.map(e => e.message).join(', ')
        if (errorMessage.includes('no field') || errorMessage.includes('priceUSD')) {
          logger.debug(`Subgraph for ${chain} ${protocolVersion} doesn't support priceUSD field, trying simplified query`)
          // Retry with simple query that doesn't include priceUSD
          try {
            result = await chainClient.query({
              query: GET_TOP_V2_PAIRS_SIMPLE_QUERY,
              variables: {
                first: poolsPerChain * 2,
                skip: 0,
              },
              fetchPolicy: 'network-only',
            })
            usedSimpleQuery = true
          } catch (retryError) {
            logger.warn(`Failed to fetch ${protocolVersion} pairs for ${chain} even with simplified query: ${retryError instanceof Error ? retryError.message : String(retryError)}`)
            result = { data: { pairs: [] }, errors: [] }
          }
        } else {
          // Check for common subgraph errors
          if (errorMessage.includes('subgraph not found') || errorMessage.includes('no allocations')) {
            logger.debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorMessage}`)
          } else {
            logger.warn(`GraphQL errors fetching ${protocolVersion} pools for ${chain}: ${errorMessage}`)
          }
        }
      }

      const pairs = result.data?.pairs || []
      if (pairs.length === 0 && !result.errors) {
        logger.info(`No ${protocolVersion} pairs found for ${chain} (chainId: ${chainId}) - subgraph may not have data for this chain`)
      } else if (pairs.length > 0 && usedSimpleQuery) {
        logger.debug(`Successfully fetched ${pairs.length} ${protocolVersion} pairs for ${chain} using simplified query`)
      }
      pools = pairs
        .slice(0, poolsPerChain)
        .map((pair: any) => transformV2Pair(pair, chain, chainId))
        .filter((pool: LocalPool | null): pool is LocalPool => pool !== null)
    } else if (protocolVersion === 'V3') {
      const probeOk = await probeV3Subgraph(chainClient)
      if (!probeOk) {
        logger.debug(`V3 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping pools fetch`)
        return []
      }

      let result
      let usedSimpleQuery = false

      try {
        result = await chainClient.query({
          query: GET_TOP_POOLS_QUERY,
          variables: {
            first: poolsPerChain * 2,
            skip: 0,
          },
          fetchPolicy: 'network-only',
        })
      } catch (error) {
        // Log the error for debugging, but continue with empty result
        const errorMessage = error instanceof Error ? error.message : String(error)
        if (errorMessage.includes('subgraph not found') || errorMessage.includes('no allocations')) {
          logger.debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorMessage}`)
        } else {
          logger.debug(`Error fetching ${protocolVersion} pools for ${chain}: ${errorMessage}`)
        }
        result = { data: { pools: [] }, errors: [] }
      }

      // Check for GraphQL errors (e.g., priceUSD field not supported)
      if (result.errors && result.errors.length > 0) {
        const errorMessage = result.errors.map(e => e.message).join(', ')
        if (errorMessage.includes('no field') || errorMessage.includes('priceUSD')) {
          logger.debug(`Subgraph for ${chain} ${protocolVersion} doesn't support priceUSD field, trying simplified query`)
          // Retry with simple query that doesn't include priceUSD
          try {
            result = await chainClient.query({
              query: GET_TOP_POOLS_SIMPLE_QUERY,
              variables: {
                first: poolsPerChain * 2,
                skip: 0,
              },
              fetchPolicy: 'network-only',
            })
            usedSimpleQuery = true
          } catch (retryError) {
            logger.warn(`Failed to fetch ${protocolVersion} pools for ${chain} even with simplified query: ${retryError instanceof Error ? retryError.message : String(retryError)}`)
            result = { data: { pools: [] }, errors: [] }
          }
        } else {
          // Check for common subgraph errors
          if (errorMessage.includes('subgraph not found') || errorMessage.includes('no allocations')) {
            logger.debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorMessage}`)
          } else {
            logger.warn(`GraphQL errors fetching ${protocolVersion} pools for ${chain}: ${errorMessage}`)
          }
        }
      }

      const v3Pools = result.data?.pools || []
      if (v3Pools.length === 0 && !result.errors) {
        logger.info(`No ${protocolVersion} pools found for ${chain} (chainId: ${chainId}) - subgraph may not have data for this chain`)
      } else if (v3Pools.length > 0 && usedSimpleQuery) {
        logger.debug(`Successfully fetched ${v3Pools.length} ${protocolVersion} pools for ${chain} using simplified query`)
      }
      pools = v3Pools
        .slice(0, poolsPerChain)
        .map((pool: any) => transformV3Pool(pool, chain, chainId))
        .filter((pool: LocalPool | null): pool is LocalPool => pool !== null)
    } else if (protocolVersion === 'V4') {
      const probeOk = await probeV4Subgraph(chainClient)
      if (!probeOk) {
        logger.debug(`V4 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping pools fetch`)
        return []
      }

      let result
      let usedSimpleQuery = false

      try {
        result = await chainClient.query({
          query: GET_TOP_V4_POOLS_QUERY,
          variables: {
            first: poolsPerChain * 2,
            skip: 0,
          },
          fetchPolicy: 'network-only',
        })
      } catch (error) {
        // Log the error for debugging, but continue with empty result
        const errorMessage = error instanceof Error ? error.message : String(error)
        if (errorMessage.includes('subgraph not found') || errorMessage.includes('no allocations')) {
          logger.debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorMessage}`)
        } else {
          logger.debug(`Error fetching ${protocolVersion} pools for ${chain}: ${errorMessage}`)
        }
        result = { data: { pools: [] }, errors: [] }
      }

      // Check for GraphQL errors (e.g., priceUSD field not supported)
      if (result.errors && result.errors.length > 0) {
        const errorMessage = result.errors.map(e => e.message).join(', ')
        if (errorMessage.includes('no field') || errorMessage.includes('priceUSD')) {
          logger.debug(`Subgraph for ${chain} ${protocolVersion} doesn't support priceUSD field, trying simplified query`)
          // Retry with simple query that doesn't include priceUSD
          try {
            result = await chainClient.query({
              query: GET_TOP_V4_POOLS_SIMPLE_QUERY,
              variables: {
                first: poolsPerChain * 2,
                skip: 0,
              },
              fetchPolicy: 'network-only',
            })
            usedSimpleQuery = true
          } catch (retryError) {
            logger.warn(`Failed to fetch ${protocolVersion} pools for ${chain} even with simplified query: ${retryError instanceof Error ? retryError.message : String(retryError)}`)
            result = { data: { pools: [] }, errors: [] }
          }
        } else {
          // Check for common subgraph errors
          if (errorMessage.includes('subgraph not found') || errorMessage.includes('no allocations')) {
            logger.debug(`Subgraph for ${chain} ${protocolVersion} not available: ${errorMessage}`)
          } else {
            logger.warn(`GraphQL errors fetching ${protocolVersion} pools for ${chain}: ${errorMessage}`)
          }
        }
      }

      const v4Pools = result.data?.pools || []
      if (v4Pools.length === 0 && !result.errors) {
        logger.info(`No ${protocolVersion} pools found for ${chain} (chainId: ${chainId}) - subgraph may not have data for this chain`)
      } else if (v4Pools.length > 0 && usedSimpleQuery) {
        logger.debug(`Successfully fetched ${v4Pools.length} ${protocolVersion} pools for ${chain} using simplified query`)
      }
      pools = v4Pools
        .slice(0, poolsPerChain)
        .map((pool: any) => transformV4Pool(pool, chain, chainId))
        .filter((pool: LocalPool | null): pool is LocalPool => pool !== null)
    }

    logger.debug(`Fetched ${pools.length} ${protocolVersion} pools for ${chain} (chainId: ${chainId})`)
    return pools
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    const errorStack = error instanceof Error ? error.stack : undefined
    logger.warn(`Error fetching ${protocolVersion} pools for ${chain}: ${errorMessage}`)
    if (errorStack && logger.debug) {
      logger.debug(`Stack trace: ${errorStack}`)
    }
    return []
  }
}

/**
 * Merge generated pools into unifiedDataSource.json pools array.
 * 报价服务 getLocalPools() 优先读 unifiedDataSource.pools，合并后 Base 等链的池子可被报价使用。
 */
function mergePoolsIntoUnifiedDataSource(localPools: LocalPool[], config: Config): void {
  if (config.mergeIntoUnifiedDataSource === false) {
    return
  }
  if (!fs.existsSync(UNIFIED_DATA_SOURCE_PATH)) {
    logger.warn(`unifiedDataSource.json not found at ${UNIFIED_DATA_SOURCE_PATH}, skip merge`)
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
    logger.info(`Merged ${added} new pools into unifiedDataSource.json (total pools: ${existingPools.length})`)
  } catch (error) {
    logger.error(`Failed to merge pools into unifiedDataSource.json: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * Main function to generate local pools data
 */
async function generateLocalPoolsData(): Promise<void> {
  const config = loadConfig()
  logger.info('Starting local pools data generation...')
  logger.info(`Configuration: batchSize=${config.batchSize}, delay=${config.delayBetweenBatches}ms, poolsPerChain=${config.poolsPerChain}`)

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

  logger.info(`Processing ${sortedChains.length} chains: ${sortedChains.join(', ')}`)
  logger.info(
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

  logger.info(`Fetching pools for protocol versions: ${protocolVersions.join(', ')}`)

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

  // Process chains in batches
  for (let i = 0; i < sortedChains.length; i += config.batchSize) {
    const batch = sortedChains.slice(i, i + config.batchSize)
    const batchNumber = Math.floor(i / config.batchSize) + 1
    const totalBatches = Math.ceil(sortedChains.length / config.batchSize)

    if (!config.progressBar || !progressBar) {
      logger.info(`Processing batch ${batchNumber}/${totalBatches} (${batch.length} chains)`)
    }

    const batchPromises = batch.map(async (chain) => {
      const chainId = getChainId(chain)

      for (const version of protocolVersions) {
        try {
          // Fetch pools for this chain and version
          const pools = await fetchPoolsForChain(chain, version, config.poolsPerChain)

          // Filter pools that need update (incremental mode)
          const poolsToAdd = config.incrementalUpdate
            ? pools.filter((pool) => needsUpdate(existingPools, pool.id, chain, chainId))
            : pools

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

          skippedCount += pools.length - poolsToAdd.length
          processedCount++

          // Update progress bar
          if (config.progressBar && progressBar) {
            progressBar.update(processedCount, { chain, version })
          }
        } catch (error) {
          errorCount++
          logger.warn(`Error processing ${chain} ${version}: ${error instanceof Error ? error.message : String(error)}`)
          processedCount++

          if (config.progressBar && progressBar) {
            progressBar.update(processedCount, { chain, version: `Error: ${version}` })
          }
        }
      }
    })

    await Promise.all(batchPromises)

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
      logger.debug(`Created directory: ${dir}`)
    }

    fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(localPools, null, 2), 'utf-8')
    logger.info(`Successfully saved ${localPools.length} pools to ${LOCAL_POOLS_PATH}`)

    // 将生成的池子合并进 unifiedDataSource.json 的 pools 数组（报价服务优先读该文件）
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

    logger.info('\n=== Statistics ===')
    logger.info(`Total pools: ${localPools.length}`)
    logger.info(`Updated: ${updatedCount}`)
    logger.info(`Skipped: ${skippedCount}`)
    logger.info(`Errors: ${errorCount}`)
    logger.info('\nBy chain:')
    for (const [chain, stats] of Object.entries(chainStats)) {
      logger.info(`  ${chain}: ${stats.total} pools (V2: ${stats.V2}, V3: ${stats.V3}, V4: ${stats.V4})`)
    }
    if (chainsWithNoData.length > 0) {
      logger.info(`\n⚠️  Chains with no data (${chainsWithNoData.length}): ${chainsWithNoData.join(', ')}`)
      logger.info('   This usually means:')
      logger.info('   1. Subgraph URL not configured for these chains (check environment variables)')
      logger.info('   2. Subgraph may not have data for these chains')
      logger.info('   3. Query failed silently (check logs above for errors)')
    }
    logger.info('==================\n')
  } catch (error) {
    logger.error(`Error saving local pools data: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  logger.info('Local pools data generation completed!')
}

// Run the script if executed directly
if (import.meta.url === pathToFileURL(process.argv[1]).href || import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  generateLocalPoolsData()
    .then(() => {
      process.exit(0)
    })
    .catch((error) => {
      logger.error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}

