/**
 * V3Pool Resolver
 *
 * Resolves V3Pool queries by fetching data from subgraph and transforming it
 * to match the frontend's expected schema format.
 *
 * V3Pool implements IPool interface and provides:
 * - Basic pool information (id, address, chain, protocolVersion, feeTier)
 * - Token information (token0, token1, token0Supply, token1Supply)
 * - Liquidity metrics (totalLiquidity, totalLiquidityPercentChange24h)
 * - Volume data (cumulativeVolume, historicalVolume)
 * - Price history (priceHistory)
 * - Transaction history (transactions)
 * - Tick data (ticks) for liquidity visualization
 */

import { resolvePoolHourDayHumanPricesFromSubgraphRow } from '@laotl5342/subgraph-math'
import { isLocalDataOnlyMode } from '../../config/localDataPreference.js'
import { getCurrentTimestamp, getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import type { HistoryDuration } from '../../types/graphql.js'
import {
  Currency as CurrencyEnum,
  GraphQLTypename,
  HistoryDuration as HistoryDurationEnum,
  PoolTransactionSortableField as PoolTransactionSortableFieldEnum,
  ProtocolVersion as ProtocolVersionEnum,
} from '../../types/graphql.js'
import type { QueryV3PoolArgs } from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { getChainApolloClientOptionsFromContext } from '../chainApolloClientOptionsFromContext.js'
import { createChainApolloClient, getChainId } from '../client.js'
import { BACKEND_MIN_USABLE_SUBGRAPH_POOL_PRICE } from '../constants/minUsableSubgraphPoolPrice.js'
import {
  GET_POOL_BURNS_QUERY,
  GET_POOL_DAY_DATA_QUERY,
  GET_POOL_HOUR_DATA_QUERY,
  GET_POOL_MINTS_QUERY,
  GET_POOL_QUERY,
  GET_POOL_SWAPS_QUERY,
  GET_POOL_TICKS_QUERY,
} from '../queries/poolQueries.js'
import type { GraphQLContext } from '../server.js'
import {
  getLocalPool,
  getLocalPoolHistoricalPrice,
  getLocalPoolHistoricalVolume,
  getLocalPoolTicks,
} from '../services/localDataService.js'
import { fetchV3PoolTicksFromRpc } from '../services/poolTicksRpcService.js'
import {
  fetchPoolTransactionsFromLocalData,
  transformV3Burn,
  transformV3Mint,
  transformV3V4Swap,
  type SubgraphV3Burn,
  type SubgraphV3Mint,
  type SubgraphV3V4Swap,
} from '../services/transactionsService.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { CACHE_TTL, getTTLByKeySync } from '../utils/CacheTTL.js'
import { safeParseFloat } from '../utils/cleanup.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { buildNestedPoolTokenParent } from '../utils/graphqlTokenParent.js'
import {
  coercePoolHistoricalVolumeForChartDuration,
  coercePoolPriceHistoryForChartDuration,
  poolHistoricalVolumeUsesHourBuckets,
  synthesizePoolHistoricalVolumeFromVolume24h,
  synthesizePoolPriceHistoryFromSpotPrice,
} from '../utils/poolHistoricalSeriesFallback.js'
import { filterSortAndTake } from '../utils/poolTransactionCursor.js'
import { resolvePlausiblePoolDayVolumeUsdFromSources } from '../utils/poolVolumeUsd.js'
import { AddressValidator } from '../utils/validation.js'

/**
 * Type definitions for V3Pool resolver
 * Compatible with:
 * - GraphQL schema: V3Pool
 * - Local JSON data (from localPools.json via LocalPoolData)
 * - ConnectRPC protobuf format (via PoolStatsV3)
 */
export interface V3PoolParent {
  pool?: {
    id?: string
    token0?: {
      id?: string
      symbol?: string
      name?: string
      decimals?: number | string | null
      [key: string]: unknown
    }
    token1?: {
      id?: string
      symbol?: string
      name?: string
      decimals?: number | string | null
      [key: string]: unknown
    }
    totalValueLockedToken0?: string | number
    totalValueLockedToken1?: string | number
    totalValueLockedUSD?: string | number
    createdAtTimestamp?: number | string
    feeTier?: string | number
    txCount?: number | string
    _localData?: {
      token0?: LocalTokenDataSource
      token1?: LocalTokenDataSource
      [key: string]: unknown
    }
    [key: string]: unknown
  }
  id?: string
  chain?: Chain
  chainId?: number
  token0?: {
    id?: string
    symbol?: string
    name?: string
    decimals?: number | string | null
    [key: string]: unknown
  }
  token1?: {
    id?: string
    symbol?: string
    name?: string
    decimals?: number | string | null
    [key: string]: unknown
  }
  totalValueLockedToken0?: string | number
  totalValueLockedToken1?: string | number
  totalValueLockedUSD?: string | number
  createdAtTimestamp?: number | string
  feeTier?: string | number
  txCount?: number | string
  _localData?: {
    token0?: LocalTokenDataSource
    token1?: LocalTokenDataSource
    [key: string]: unknown
  }
  [key: string]: unknown
}

/**
 * Get pool ID from parent object
 * Extracts ID from parent object, supporting both direct ID and nested pool.id
 *
 * @param parent - V3Pool parent object
 * @returns Pool ID string or undefined
 */
export function getPoolIdFromParent(parent: V3PoolParent | undefined | null): string | undefined {
  if (!parent) {
    return undefined
  }
  const poolId = parent.pool?.id || parent.id
  return poolId && typeof poolId === 'string' ? poolId : undefined
}

/**
 * Get 42-char address from V3Pool parent (与 V4 pool.poolId 优先级模式一致)
 * V3 使用 address (42-char)，优先从 pool.address / parent.address 获取，再 fallback 到 pool.id / parent.id
 *
 * @param parent - V3Pool parent object
 * @returns 42-char address if valid, otherwise best-effort string
 */
export function getAddressFromV3PoolParent(parent: V3PoolParent | undefined | null): string {
  if (!parent) {
    return ''
  }
  const pool = parent.pool as { id?: string; address?: string } | undefined
  const directAddress = (parent as { address?: string }).address
  const poolAddress = pool?.address
  const poolId = pool?.id || (parent as { id?: string }).id
  const candidate = poolAddress ?? directAddress ?? poolId
  if (candidate && typeof candidate === 'string') {
    const sanitized =
      AddressValidator.sanitizePool(candidate, 'V3') || AddressValidator.sanitize(candidate)
    if (sanitized) {
      return sanitized
    }
    return candidate
  }
  return ''
}

/**
 * Extract pool object from parent
 * Handles both direct pool data and nested pool wrapper
 *
 * @param parent - V3Pool parent object
 * @returns Pool object or parent itself
 */
export function getPoolFromParent(parent: V3PoolParent | undefined | null): V3PoolParent | null {
  if (!parent) {
    return null
  }
  return parent.pool || parent
}

function parseDecimalsForV3PoolPricing(
  decimals: number | string | null | undefined,
): number | undefined {
  if (decimals === null || decimals === undefined) {
    return undefined
  }
  if (typeof decimals === 'number') {
    return decimals
  }
  const parsed = parseInt(String(decimals), 10)
  return isNaN(parsed) ? undefined : parsed
}

function getPoolTokenDecimalsForV3Pricing(poolParent: V3PoolParent): { d0: number; d1: number } {
  const pool = getPoolFromParent(poolParent)
  return {
    d0: parseDecimalsForV3PoolPricing(pool?.token0?.decimals) ?? 18,
    d1: parseDecimalsForV3PoolPricing(pool?.token1?.decimals) ?? 18,
  }
}

function getPoolTokenAddressesForLocalTransactions(poolParent: V3PoolParent): {
  token0?: string
  token1?: string
} {
  const pool = getPoolFromParent(poolParent)
  const token0Raw =
    typeof pool?.token0?.address === 'string'
      ? pool.token0.address
      : typeof pool?.token0?.id === 'string'
      ? pool.token0.id
      : undefined
  const token1Raw =
    typeof pool?.token1?.address === 'string'
      ? pool.token1.address
      : typeof pool?.token1?.id === 'string'
      ? pool.token1.id
      : undefined
  const normalize = (value?: string): string | undefined => {
    if (!value || typeof value !== 'string') {
      return undefined
    }
    const lower = value.includes(':') ? value.split(':').pop()?.toLowerCase() : value.toLowerCase()
    return lower || undefined
  }
  return {
    token0: normalize(token0Raw),
    token1: normalize(token1Raw),
  }
}
function mapPoolHistoricalVolumeRowsToTimestampedAmounts(
  poolIdLower: string,
  rows: unknown,
): ResolversParentTypes['TimestampedAmount'][] {
  if (!Array.isArray(rows) || rows.length === 0) {
    return []
  }
  return rows
    .filter(
      (item): item is { timestamp?: number | string; value?: number | string } =>
        item !== null && item !== undefined && typeof item === 'object',
    )
    .map((item) => {
      const itemTimestamp = item.timestamp
        ? typeof item.timestamp === 'number'
          ? Math.floor(item.timestamp)
          : parseInt(String(item.timestamp), 10)
        : 0
      const itemValue = item.value ? safeParseFloat(String(item.value)) ?? 0 : 0
      return {
        id: `${poolIdLower}_${itemTimestamp}_${itemValue}`,
        timestamp: isNaN(itemTimestamp) ? 0 : itemTimestamp,
        value: isNaN(itemValue) ? 0 : itemValue,
        currency: CurrencyEnum.Usd,
        __typename: GraphQLTypename.TimestampedAmount,
      } as ResolversParentTypes['TimestampedAmount']
    })
    .filter(
      (item: ResolversParentTypes['TimestampedAmount']) => item.timestamp > 0 && item.value >= 0,
    )
}

function applyPoolHistoricalVolumeWindow(
  poolIdLower: string,
  rows: ResolversParentTypes['TimestampedAmount'][],
  duration: HistoryDuration,
  days: number,
): ResolversParentTypes['TimestampedAmount'][] {
  const points = rows.map((row) => ({ timestamp: row.timestamp, value: row.value }))
  const coerced = coercePoolHistoricalVolumeForChartDuration(
    points,
    duration,
    days,
    getCurrentUnixTimestamp(),
  )
  return mapPoolHistoricalVolumeRowsToTimestampedAmounts(poolIdLower, coerced)
}

/** Local JSON / parent / historicalPoolVolume.json before subgraph (production local-first closed loop). */
function resolveV3PoolHistoricalVolumeFromLocal(
  poolParent: V3PoolParent,
  poolIdLower: string,
  validatedChain: Chain,
  days: number,
  duration: HistoryDuration,
): ResolversParentTypes['TimestampedAmount'][] | null {
  const pool = getPoolFromParent(poolParent)
  if (pool && typeof pool === 'object' && 'historicalVolume' in pool) {
    const parentHistoricalVolume = (pool as { historicalVolume?: unknown }).historicalVolume
    if (
      parentHistoricalVolume &&
      Array.isArray(parentHistoricalVolume) &&
      parentHistoricalVolume.length > 0
    ) {
      const mapped = applyPoolHistoricalVolumeWindow(
        poolIdLower,
        mapPoolHistoricalVolumeRowsToTimestampedAmounts(poolIdLower, parentHistoricalVolume),
        duration,
        days,
      )
      if (mapped.length > 0) {
        return mapped
      }
    }
  }

  const fromFile = getLocalPoolHistoricalVolume(validatedChain, poolIdLower)
  if (fromFile && fromFile.length > 0) {
    const mapped = applyPoolHistoricalVolumeWindow(
      poolIdLower,
      mapPoolHistoricalVolumeRowsToTimestampedAmounts(poolIdLower, fromFile),
      duration,
      days,
    )
    if (mapped.length > 0) {
      return mapped
    }
  }

  const chainId = getChainId(validatedChain)
  const localPool = chainId != null ? getLocalPool(chainId, poolIdLower) : null
  if (
    localPool?.historicalVolume &&
    Array.isArray(localPool.historicalVolume) &&
    localPool.historicalVolume.length > 0
  ) {
    const mapped = applyPoolHistoricalVolumeWindow(
      poolIdLower,
      mapPoolHistoricalVolumeRowsToTimestampedAmounts(poolIdLower, localPool.historicalVolume),
      duration,
      days,
    )
    if (mapped.length > 0) {
      return mapped
    }
  }

  const poolFromParent = getPoolFromParent(poolParent)

  const volume24h = resolvePlausiblePoolDayVolumeUsdFromSources(poolFromParent, localPool)
  if (volume24h != null) {
    const synthesized = synthesizePoolHistoricalVolumeFromVolume24h(volume24h, duration)
    if (synthesized.length > 0) {
      const mapped = applyPoolHistoricalVolumeWindow(
        poolIdLower,
        mapPoolHistoricalVolumeRowsToTimestampedAmounts(poolIdLower, synthesized),
        duration,
        days,
      )
      if (mapped.length > 0) {
        return mapped
      }
    }
  }

  return null
}

type PoolPriceHistoryLocalRow = {
  timestamp?: number | string
  token0Price?: number | string
  token1Price?: number | string
}

/** Local / parent `priceHistory` JSON rows → GraphQL TimestampedPoolPrice. */
function mapPoolPriceHistoryRowsToTimestampedPoolPrices(
  poolIdLower: string,
  rows: unknown,
): ResolversParentTypes['TimestampedPoolPrice'][] {
  if (!Array.isArray(rows) || rows.length === 0) {
    return []
  }
  return rows
    .filter(
      (item): item is PoolPriceHistoryLocalRow =>
        item !== null && item !== undefined && typeof item === 'object',
    )
    .map((item) => {
      const itemTimestamp = item.timestamp
        ? typeof item.timestamp === 'number'
          ? Math.floor(item.timestamp)
          : parseInt(String(item.timestamp), 10)
        : 0
      const token0Price =
        item.token0Price != null ? safeParseFloat(String(item.token0Price)) ?? 0 : 0
      const token1Price =
        item.token1Price != null ? safeParseFloat(String(item.token1Price)) ?? 0 : 0
      const timestamp = isNaN(itemTimestamp) ? 0 : itemTimestamp
      return {
        id: `poolPrice:${poolIdLower}:${timestamp}`,
        timestamp,
        token0Price: isNaN(token0Price) ? 0 : token0Price,
        token1Price: isNaN(token1Price) ? 0 : token1Price,
        poolId: poolIdLower,
        __typename: GraphQLTypename.TimestampedPoolPrice,
      } as ResolversParentTypes['TimestampedPoolPrice']
    })
    .filter((item) => item.timestamp > 0)
}

function applyPoolPriceHistoryWindow(
  poolIdLower: string,
  rows: ResolversParentTypes['TimestampedPoolPrice'][],
  duration: HistoryDuration,
  days: number,
): ResolversParentTypes['TimestampedPoolPrice'][] {
  const points = rows.map((row) => ({
    timestamp: row.timestamp,
    token0Price: row.token0Price,
    token1Price: row.token1Price,
  }))
  const coerced = coercePoolPriceHistoryForChartDuration(
    points,
    duration,
    days,
    getCurrentUnixTimestamp(),
  )
  return mapPoolPriceHistoryRowsToTimestampedPoolPrices(poolIdLower, coerced)
}

/** Local JSON / parent / historicalPoolPrice.json before subgraph (production local-first closed loop). */
function resolveV3PoolPriceHistoryFromLocal(
  poolParent: V3PoolParent,
  poolIdLower: string,
  validatedChain: Chain,
  days: number,
  duration: HistoryDuration,
): ResolversParentTypes['TimestampedPoolPrice'][] | null {
  const pool = getPoolFromParent(poolParent)
  if (pool && typeof pool === 'object' && 'priceHistory' in pool) {
    const parentPriceHistory = (pool as { priceHistory?: unknown }).priceHistory
    if (parentPriceHistory && Array.isArray(parentPriceHistory) && parentPriceHistory.length > 0) {
      const mapped = applyPoolPriceHistoryWindow(
        poolIdLower,
        mapPoolPriceHistoryRowsToTimestampedPoolPrices(poolIdLower, parentPriceHistory),
        duration,
        days,
      )
      if (mapped.length > 0) {
        return mapped
      }
    }
  }

  const fromFile = getLocalPoolHistoricalPrice(validatedChain, poolIdLower)
  if (fromFile && fromFile.length > 0) {
    const mapped = applyPoolPriceHistoryWindow(
      poolIdLower,
      mapPoolPriceHistoryRowsToTimestampedPoolPrices(poolIdLower, fromFile),
      duration,
      days,
    )
    if (mapped.length > 0) {
      return mapped
    }
  }

  const chainId = getChainId(validatedChain)
  const localPool = chainId != null ? getLocalPool(chainId, poolIdLower) : null
  if (
    localPool?.priceHistory &&
    Array.isArray(localPool.priceHistory) &&
    localPool.priceHistory.length > 0
  ) {
    const mapped = applyPoolPriceHistoryWindow(
      poolIdLower,
      mapPoolPriceHistoryRowsToTimestampedPoolPrices(poolIdLower, localPool.priceHistory),
      duration,
      days,
    )
    if (mapped.length > 0) {
      return mapped
    }
  }

  return null
}

function readSpotPoolPricesFromSources(
  ...sources: unknown[]
): { token0Price: number; token1Price: number } | null {
  for (const src of sources) {
    if (!src || typeof src !== 'object') {
      continue
    }
    const row = src as { token0Price?: unknown; token1Price?: unknown }
    const token0Price = row.token0Price != null ? safeParseFloat(String(row.token0Price)) : null
    const token1Price = row.token1Price != null ? safeParseFloat(String(row.token1Price)) : null
    if (
      token0Price != null &&
      token1Price != null &&
      Number.isFinite(token0Price) &&
      Number.isFinite(token1Price) &&
      token0Price > 0 &&
      token1Price > 0
    ) {
      return { token0Price, token1Price }
    }
  }
  return null
}

/** Local pool spot prices → flat price series when subgraph / JSON history are unavailable. */
function resolveV3PoolPriceHistoryFromSpot(
  poolParent: V3PoolParent,
  poolIdLower: string,
  validatedChain: Chain,
  duration: HistoryDuration,
  days: number,
): ResolversParentTypes['TimestampedPoolPrice'][] | null {
  const poolFromParent = getPoolFromParent(poolParent)
  const chainId = getChainId(validatedChain)
  const localPool = chainId != null ? getLocalPool(chainId, poolIdLower) : null
  let spot = readSpotPoolPricesFromSources(poolFromParent, localPool)
  if (!spot) {
    const fromFile = getLocalPoolHistoricalPrice(validatedChain, poolIdLower)
    const latest = fromFile?.[fromFile.length - 1]
    if (
      latest &&
      Number.isFinite(latest.token0Price) &&
      Number.isFinite(latest.token1Price) &&
      latest.token0Price > 0 &&
      latest.token1Price > 0
    ) {
      spot = { token0Price: latest.token0Price, token1Price: latest.token1Price }
    }
  }
  if (!spot) {
    return null
  }
  const synthesized = synthesizePoolPriceHistoryFromSpotPrice(
    spot.token0Price,
    spot.token1Price,
    duration,
  )
  if (synthesized.length === 0) {
    return null
  }
  const mapped = applyPoolPriceHistoryWindow(
    poolIdLower,
    synthesized.map((point) => ({
      id: `poolPrice:${poolIdLower}:${point.timestamp}`,
      timestamp: point.timestamp,
      token0Price: point.token0Price,
      token1Price: point.token1Price,
      poolId: poolIdLower,
      __typename: GraphQLTypename.TimestampedPoolPrice,
    })),
    duration,
    days,
  )
  return mapped.length > 0 ? mapped : null
}

type V3PoolSubgraphHourDayRow = {
  periodStartUnix?: number | string
  date?: number | string
  token0Price?: number | string
  token1Price?: number | string
  sqrtPrice?: number | string
  tick?: number | string | null
}

function mapV3PoolSubgraphHourDayRowsToPriceHistory(
  poolIdLower: string,
  rows: Array<V3PoolSubgraphHourDayRow | undefined | null>,
  poolParent: V3PoolParent,
  timestampField: 'periodStartUnix' | 'date',
): ResolversParentTypes['TimestampedPoolPrice'][] {
  const { d0, d1 } = getPoolTokenDecimalsForV3Pricing(poolParent)
  return rows
    .reverse()
    .map((row) => {
      const rawTimestamp =
        row &&
        typeof row === 'object' &&
        timestampField in row &&
        row[timestampField] !== undefined &&
        row[timestampField] !== null
          ? typeof row[timestampField] === 'number'
            ? Math.floor(row[timestampField] as number)
            : parseInt(String(row[timestampField]), 10)
          : 0
      const timestamp = isNaN(rawTimestamp) ? 0 : rawTimestamp
      const { token0Price: finalToken0Price, token1Price: finalToken1Price } =
        resolvePoolHourDayHumanPricesFromSubgraphRow(row ?? {}, d0, d1, {
          minSubgraphPrice: BACKEND_MIN_USABLE_SUBGRAPH_POOL_PRICE,
        })
      return {
        id: `poolPrice:${poolIdLower}:${timestamp}`,
        timestamp,
        token0Price: finalToken0Price,
        token1Price: finalToken1Price,
        poolId: poolIdLower,
        __typename: GraphQLTypename.TimestampedPoolPrice,
      } as ResolversParentTypes['TimestampedPoolPrice']
    })
    .filter((item) => item.timestamp > 0)
}

/** Subgraph / gateway / transport failures that should not spam warn (align with V2Pair historicalVolume). */
function isLikelyV3HistoricalVolumeSubgraphOrTransportError(message: string): boolean {
  const m = message.toLowerCase()
  return (
    m.includes('network') ||
    m.includes('subgraph') ||
    m.includes('econnrefused') ||
    m.includes('econnreset') ||
    m.includes('etimedout') ||
    m.includes('timeout') ||
    m.includes('timed out') ||
    m.includes('fetch failed') ||
    m.includes('failed to fetch') ||
    m.includes('indexer') ||
    m.includes('bad indexers') ||
    m.includes('aborted') ||
    m.includes('aborterror') ||
    m.includes('unavailable') ||
    m.includes('too far behind') ||
    m.includes('no allocations') ||
    m.includes('status code 502') ||
    m.includes('status code 503') ||
    m.includes('status code 504') ||
    m.includes('socket hang up') ||
    m.includes('graphql') ||
    m.includes('status code 429') ||
    m.includes('status code 400')
  )
}

/**
 * Get totalValueLockedUSD from parent object
 * Checks multiple possible locations in the parent structure
 *
 * @param parent - V3Pool parent object
 * @returns TVL value as number, or null if not found
 */
export function getTvlFromParent(parent: V3PoolParent | undefined | null): number | null {
  if (!parent) {
    return null
  }

  const pool = getPoolFromParent(parent)
  if (!pool || typeof pool !== 'object') {
    return null
  }

  // Check direct totalValueLockedUSD field
  if (
    'totalValueLockedUSD' in pool &&
    pool.totalValueLockedUSD !== undefined &&
    pool.totalValueLockedUSD !== null
  ) {
    const tvl = safeParseFloat(pool.totalValueLockedUSD.toString())
    if (tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl > 0) {
      return tvl
    }
  }

  // Check totalLiquidity field (Amount object format)
  if (
    'totalLiquidity' in pool &&
    pool.totalLiquidity !== undefined &&
    pool.totalLiquidity !== null
  ) {
    const liquidity = pool.totalLiquidity
    if (typeof liquidity === 'object' && liquidity !== null && 'value' in liquidity) {
      const tvl = safeParseFloat((liquidity as { value?: number | string }).value?.toString())
      if (tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl > 0) {
        return tvl
      }
    } else if (typeof liquidity === 'number' || typeof liquidity === 'string') {
      const tvl = safeParseFloat(liquidity.toString())
      if (tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl > 0) {
        return tvl
      }
    }
  }

  // Check totalLiquidityAmount field (Amount object format from data source)
  if (
    'totalLiquidityAmount' in pool &&
    pool.totalLiquidityAmount !== undefined &&
    pool.totalLiquidityAmount !== null
  ) {
    const totalLiquidityAmount = pool.totalLiquidityAmount as {
      value?: number | string
      currency?: string
      id?: string
    }
    if (
      totalLiquidityAmount &&
      typeof totalLiquidityAmount === 'object' &&
      'value' in totalLiquidityAmount
    ) {
      const tvl = safeParseFloat(totalLiquidityAmount.value?.toString())
      if (tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl > 0) {
        return tvl
      }
    }
  }

  return null
}

/**
 * Get totalLiquidityPercentChange24h from parent object
 * Checks if parent already has this calculated value (e.g., from local data source)
 *
 * @param parent - V3Pool parent object
 * @returns Percentage change as Amount object, or null if not found
 */
export function getLiquidityPercentChange24hFromParent(parent: V3PoolParent | undefined | null): {
  value: number
  currency: typeof CurrencyEnum.Usd
  __typename: typeof GraphQLTypename.Amount
} | null {
  if (!parent) {
    return null
  }

  const pool = getPoolFromParent(parent)
  if (!pool || typeof pool !== 'object') {
    return null
  }

  // Check direct totalLiquidityPercentChange24h field
  if (
    'totalLiquidityPercentChange24h' in pool &&
    pool.totalLiquidityPercentChange24h !== undefined &&
    pool.totalLiquidityPercentChange24h !== null
  ) {
    const change = pool.totalLiquidityPercentChange24h
    if (typeof change === 'object' && change !== null && 'value' in change) {
      const value = safeParseFloat((change as { value?: number | string }).value?.toString())
      if (value !== null && !isNaN(value) && isFinite(value)) {
        return {
          value: isNaN(value) ? 0 : value,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        }
      }
    } else if (typeof change === 'number' || typeof change === 'string') {
      const value = safeParseFloat(change.toString())
      if (value !== null && !isNaN(value) && isFinite(value)) {
        return {
          value: isNaN(value) ? 0 : value,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        }
      }
    }
  }

  return null
}

/**
 * Get cumulativeVolume from parent object for a specific duration
 * Checks if parent already has this calculated value (e.g., from local data source)
 *
 * @param parent - V3Pool parent object
 * @param duration - HistoryDuration enum value
 * @returns Volume as Amount object, or null if not found
 */
export function getCumulativeVolumeFromParent(
  parent: V3PoolParent | undefined | null,
  duration: HistoryDuration,
): {
  value: number
  currency: typeof CurrencyEnum.Usd
  __typename: typeof GraphQLTypename.Amount
} | null {
  if (!parent) {
    return null
  }

  const pool = getPoolFromParent(parent)
  if (!pool || typeof pool !== 'object') {
    return null
  }

  // ✅ Day duration: only trust plausible 24h volume (subgraph Pool.volumeUSD is lifetime cumulative).
  if (duration === HistoryDurationEnum.Day) {
    const chainId =
      typeof parent.chainId === 'number' && Number.isFinite(parent.chainId)
        ? parent.chainId
        : parent.chain
        ? getChainId(parent.chain as Chain)
        : null
    const poolAddress = getAddressFromV3PoolParent(parent)
    const localPool =
      chainId != null && poolAddress ? getLocalPool(chainId, poolAddress.toLowerCase()) : null
    const dayVolume = resolvePlausiblePoolDayVolumeUsdFromSources(pool, localPool)
    if (dayVolume != null) {
      return {
        value: dayVolume,
        currency: CurrencyEnum.Usd,
        __typename: GraphQLTypename.Amount,
      }
    }
  }

  // ✅ 优先级2b: For Month duration, check volume30d field (from LocalPoolDataSource)
  if (duration === HistoryDurationEnum.Month) {
    if ('volume30d' in pool && pool.volume30d !== undefined && pool.volume30d !== null) {
      const volume = pool.volume30d
      if (typeof volume === 'object' && volume !== null && 'value' in volume) {
        const value = safeParseFloat((volume as { value?: number | string }).value?.toString())
        if (value !== null && !isNaN(value) && isFinite(value) && value >= 0) {
          return {
            value: isNaN(value) ? 0 : value,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
        }
      } else if (typeof volume === 'number' || typeof volume === 'string') {
        const value = safeParseFloat(volume.toString())
        if (value !== null && !isNaN(value) && isFinite(value) && value >= 0) {
          return {
            value: isNaN(value) ? 0 : value,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
        }
      }
    }
  }

  // ✅ 优先级3: Check direct cumulativeVolume field
  if (
    'cumulativeVolume' in pool &&
    pool.cumulativeVolume !== undefined &&
    pool.cumulativeVolume !== null
  ) {
    const volume = pool.cumulativeVolume
    if (typeof volume === 'object' && volume !== null && 'value' in volume) {
      const value = safeParseFloat((volume as { value?: number | string }).value?.toString())
      if (value !== null && !isNaN(value) && isFinite(value) && value >= 0) {
        return {
          value: isNaN(value) ? 0 : value,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        }
      }
    } else if (typeof volume === 'number' || typeof volume === 'string') {
      const value = safeParseFloat(volume.toString())
      if (value !== null && !isNaN(value) && isFinite(value) && value >= 0) {
        return {
          value: isNaN(value) ? 0 : value,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        }
      }
    }
  }

  return null
}

/**
 * Calculate duration in days for HistoryDuration enum
 */
export function durationToDays(duration: HistoryDuration): number {
  switch (duration) {
    case HistoryDurationEnum.FiveMinute:
      return 1 / (24 * 12) // Less than 1 day
    case HistoryDurationEnum.Hour:
      return 1 / 24
    case HistoryDurationEnum.Day:
      return 1
    case HistoryDurationEnum.Week:
      return 7
    case HistoryDurationEnum.Month:
      return 30
    case HistoryDurationEnum.Year:
      return 365
    case HistoryDurationEnum.Max:
      return 10000 // Large number for max
    default:
      return 30
  }
}

/**
 * Get chain and address from GraphQLContext and parent
 * Priority: GraphQLContext > parent.chain/parent.address > defaults
 *
 * @param parent - V3Pool parent object
 * @param graphQLContext - GraphQL context object
 * @returns Object with validated chain and address
 */
export function getChainAndAddressFromContext(
  parent: V3PoolParent | undefined | null,
  graphQLContext: GraphQLContext,
): { chain: Chain; address: string } {
  // ✅ 优先级 1: 从 GraphQLContext 获取（cacheDataSource 缺失时仅用 parent / 默认链）
  const contextChain = graphQLContext?.cacheDataSource?.chain
  const address = getAddressFromV3PoolParent(parent) || getPoolIdFromParent(parent) || ''

  // ✅ 优先级 2: 从 parent 获取 chain
  const parentChain = parent?.chain

  // ✅ 确定使用的 chain
  const chainValue = contextChain || parentChain || ChainEnum.Ethereum

  try {
    const validatedChain = AddressValidator.validateChain(
      typeof chainValue === 'string' ? chainValue : (chainValue as Chain),
      'chain',
    )
    return { chain: validatedChain, address }
  } catch (error) {
    getLogger().warn('V3PoolResolver: Invalid chain, defaulting to ETHEREUM', {
      chain: chainValue,
      error,
    })
    return { chain: ChainEnum.Ethereum, address }
  }
}

/**
 * Build cache key for V3Pool using QueryV3PoolArgs
 * Ensures type consistency with query parameters
 *
 * @param chain - Chain enum value
 * @param address - Pool address
 * @param suffix - Optional suffix for sub-field cache keys (e.g., 'cumulativeVolume', 'liquidityChange24h')
 * @returns Cache key string
 */
export function buildV3PoolCacheKey(chain: Chain, address: string, suffix?: string): string {
  const baseKey = CacheKeys.v3Pool({ chain, address } as QueryV3PoolArgs)
  return suffix ? `${baseKey}:${suffix}` : baseKey
}

export const V3PoolResolvers = {
  V3Pool: {
    // Basic field mappings
    id: (parent: ResolversParentTypes['V3Pool']) => getPoolIdFromParent(parent as V3PoolParent),

    protocolVersion: () => ProtocolVersionEnum.V3,

    chain: (parent: ResolversParentTypes['V3Pool'], _: unknown, graphQLContext: GraphQLContext) => {
      const poolParent = parent as V3PoolParent
      // ✅ 优先级：GraphQLContext > parent > default
      // Schema: chain: Chain! (无参数，所以不从 args 获取)
      const chainValue =
        graphQLContext?.cacheDataSource?.chain || poolParent?.chain || ChainEnum.Ethereum
      try {
        return AddressValidator.validateChain(
          typeof chainValue === 'string' ? chainValue : (chainValue as Chain),
          'chain',
        )
      } catch (error) {
        getLogger().warn('V3PoolResolver.chain: Invalid chain, defaulting to ETHEREUM', {
          chain: chainValue,
          error,
        })
        return ChainEnum.Ethereum
      }
    },

    address: (parent: ResolversParentTypes['V3Pool']) => {
      const addr = getAddressFromV3PoolParent(parent as V3PoolParent)
      if (addr) {
        return addr.startsWith('0x') ? addr.toLowerCase() : addr
      }
      const poolId = getPoolIdFromParent(parent as V3PoolParent)
      if (!poolId || typeof poolId !== 'string') {
        return undefined
      }
      return poolId.startsWith('0x') ? poolId.toLowerCase() : poolId
    },

    createdAtTimestamp: async (parent: ResolversParentTypes['V3Pool']) => {
      const pool = getPoolFromParent(parent as V3PoolParent)
      if (
        pool &&
        typeof pool === 'object' &&
        'createdAtTimestamp' in pool &&
        pool.createdAtTimestamp !== undefined &&
        pool.createdAtTimestamp !== null
      ) {
        const timestamp = pool.createdAtTimestamp
        if (typeof timestamp === 'number') {
          return Math.floor(timestamp)
        }
        if (typeof timestamp === 'string') {
          const parsed = parseInt(timestamp, 10)
          return isNaN(parsed) ? null : parsed
        }
      }
      return null
    },

    feeTier: async (parent: ResolversParentTypes['V3Pool']) => {
      const pool = getPoolFromParent(parent as V3PoolParent)
      if (
        pool &&
        typeof pool === 'object' &&
        'feeTier' in pool &&
        pool.feeTier !== undefined &&
        pool.feeTier !== null
      ) {
        // ✅ 返回原始的整数 feeTier（如 3000），而不是除以 10000
        // 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
        // Percent 构造函数需要整数（BigInt），不能是浮点数或 NaN
        // 数据源中的 feeTier 通常是整数（如 3000 表示 0.3%），直接返回
        const feeTierValue = safeParseFloat(pool.feeTier.toString())

        // ✅ 严格验证：确保 feeTierValue 是有效的数字（不是 null, NaN, 或 Infinity）
        if (feeTierValue !== null && isFinite(feeTierValue) && !isNaN(feeTierValue)) {
          // 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
          // 但这种情况不应该出现，因为数据源中的 feeTier 通常是整数（如 3000）
          // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
          if (feeTierValue < 1) {
            // 已经是小数形式，转换为整数（乘以 10000）
            // 注意：这可能是数据错误，但为了兼容性，我们进行转换
            const result = feeTierValue * 10000
            // ✅ 再次验证结果，确保不是 NaN
            if (isFinite(result) && !isNaN(result)) {
              const rounded = Math.round(result)
              // ✅ 最终验证：确保 rounded 不是 NaN
              return isFinite(rounded) && !isNaN(rounded) ? rounded : 3000 // 默认值
            }
            return 3000 // 默认值
          } else {
            // 已经是整数形式，直接返回（四舍五入以确保是整数）
            const rounded = Math.round(feeTierValue)
            // ✅ 最终验证：确保 rounded 不是 NaN
            return isFinite(rounded) && !isNaN(rounded) ? rounded : 3000 // 默认值
          }
        }
      }
      // ✅ 如果无法解析或无效，返回默认值而不是 null
      // 前端需要整数用于 BigInt 转换，null 会导致错误
      return 3000 // 默认 feeTier (0.3%)
    },

    txCount: async (parent: ResolversParentTypes['V3Pool']) => {
      const pool = getPoolFromParent(parent as V3PoolParent)
      if (
        pool &&
        typeof pool === 'object' &&
        'txCount' in pool &&
        pool.txCount !== undefined &&
        pool.txCount !== null
      ) {
        const txCount = pool.txCount
        if (typeof txCount === 'number') {
          return Math.floor(txCount)
        }
        if (typeof txCount === 'string') {
          const parsed = parseInt(txCount, 10)
          return isNaN(parsed) ? 0 : parsed
        }
      }
      return 0
    },

    token0: async (parent: ResolversParentTypes['V3Pool']) => {
      const poolParent = parent as V3PoolParent
      const pool = getPoolFromParent(poolParent)
      if (
        pool &&
        typeof pool === 'object' &&
        'token0' in pool &&
        pool.token0 !== undefined &&
        pool.token0 !== null
      ) {
        const token0 = pool.token0
        const tokenId = token0.id
        if (!tokenId || typeof tokenId !== 'string') {
          return null
        }

        const localData = pool._localData || poolParent._localData
        return buildNestedPoolTokenParent({
          tokenId,
          chain: poolParent.chain || ChainEnum.Ethereum,
          symbol: token0.symbol,
          name: token0.name,
          decimals: token0.decimals,
          localData:
            localData && typeof localData === 'object' && 'token0' in localData
              ? localData.token0
              : undefined,
        })
      }
      return null
    },

    token1: async (parent: ResolversParentTypes['V3Pool']) => {
      const poolParent = parent as V3PoolParent
      const pool = getPoolFromParent(poolParent)
      if (
        pool &&
        typeof pool === 'object' &&
        'token1' in pool &&
        pool.token1 !== undefined &&
        pool.token1 !== null
      ) {
        const token1 = pool.token1
        const tokenId = token1.id
        if (!tokenId || typeof tokenId !== 'string') {
          return null
        }

        const localData = pool._localData || poolParent._localData
        return buildNestedPoolTokenParent({
          tokenId,
          chain: poolParent.chain || ChainEnum.Ethereum,
          symbol: token1.symbol,
          name: token1.name,
          decimals: token1.decimals,
          localData:
            localData && typeof localData === 'object' && 'token1' in localData
              ? localData.token1
              : undefined,
        })
      }
      return null
    },

    token0Supply: async (parent: ResolversParentTypes['V3Pool']) => {
      const pool = getPoolFromParent(parent as V3PoolParent)
      if (
        pool &&
        typeof pool === 'object' &&
        'totalValueLockedToken0' in pool &&
        pool.totalValueLockedToken0 !== undefined &&
        pool.totalValueLockedToken0 !== null
      ) {
        // Convert BigDecimal to Float, safely handling NaN
        const value = safeParseFloat(pool.totalValueLockedToken0.toString())
        return value ?? 0
      }
      return 0
    },

    token1Supply: async (parent: ResolversParentTypes['V3Pool']) => {
      const pool = getPoolFromParent(parent as V3PoolParent)
      if (
        pool &&
        typeof pool === 'object' &&
        'totalValueLockedToken1' in pool &&
        pool.totalValueLockedToken1 !== undefined &&
        pool.totalValueLockedToken1 !== null
      ) {
        // Convert BigDecimal to Float, safely handling NaN
        const value = safeParseFloat(pool.totalValueLockedToken1.toString())
        return value ?? 0
      }
      return 0
    },

    totalLiquidity: async (parent: ResolversParentTypes['V3Pool']) => {
      const pool = getPoolFromParent(parent as V3PoolParent)
      if (!pool || typeof pool !== 'object') {
        return null
      }

      // First, try to get from totalLiquidityAmount (Amount object format from data source)
      if (
        'totalLiquidityAmount' in pool &&
        pool.totalLiquidityAmount !== undefined &&
        pool.totalLiquidityAmount !== null
      ) {
        const totalLiquidityAmount = pool.totalLiquidityAmount as {
          value?: number | string
          currency?: string
          id?: string
        }
        if (
          totalLiquidityAmount &&
          typeof totalLiquidityAmount === 'object' &&
          'value' in totalLiquidityAmount
        ) {
          const value = safeParseFloat(totalLiquidityAmount.value?.toString())
          if (value !== null && !isNaN(value)) {
            return {
              value,
              currency: (totalLiquidityAmount.currency as CurrencyEnum) || CurrencyEnum.Usd,
              id: totalLiquidityAmount.id,
              __typename: GraphQLTypename.Amount,
            }
          }
        }
      }

      // Second, try to get from totalLiquidity (string format from data source)
      if (
        'totalLiquidity' in pool &&
        pool.totalLiquidity !== undefined &&
        pool.totalLiquidity !== null
      ) {
        const value = safeParseFloat(pool.totalLiquidity.toString())
        if (value !== null && !isNaN(value)) {
          return {
            value,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
        }
      }

      // Third, fallback to totalValueLockedUSD (for backward compatibility)
      if (
        'totalValueLockedUSD' in pool &&
        pool.totalValueLockedUSD !== undefined &&
        pool.totalValueLockedUSD !== null
      ) {
        // Handle both object format (Amount) and string/number format
        let value: number | null = null
        if (
          typeof pool.totalValueLockedUSD === 'object' &&
          pool.totalValueLockedUSD !== null &&
          'value' in pool.totalValueLockedUSD
        ) {
          value = safeParseFloat(
            (pool.totalValueLockedUSD as { value?: number | string }).value?.toString(),
          )
        } else {
          value = safeParseFloat(pool.totalValueLockedUSD.toString())
        }
        if (value !== null && !isNaN(value)) {
          return {
            value,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
        }
      }

      return null
    },

    /**
     * Calculate 24h liquidity change percentage
     *
     * 缓存策略：
     * - 优先从父对象获取数据（如 localPools.json）
     * - 检查缓存（避免重复查询）
     * - 如果缓存未命中且父对象无数据，则查询 subgraph
     * - 缓存结果以供后续使用
     */
    totalLiquidityPercentChange24h: async (
      parent: ResolversParentTypes['V3Pool'],
      _: unknown,
      graphQLContext: GraphQLContext,
    ) => {
      const poolParent = parent as V3PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId) {
        return { value: 0, currency: CurrencyEnum.Usd, __typename: GraphQLTypename.Amount }
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        poolParent,
        graphQLContext,
      )
      const poolIdLower = address.toLowerCase()

      try {
        // ✅ 使用统一的缓存键构建函数，确保类型一致性
        const cacheKey = buildV3PoolCacheKey(validatedChain, poolIdLower, 'liquidityChange24h')
        const cached = getCached<{
          value: number
          currency: typeof CurrencyEnum.Usd
          __typename: GraphQLTypename.Amount
        }>(cacheKey)
        if (cached) {
          getLogger().debug('V3Pool totalLiquidityPercentChange24h cache HIT', {
            chain: validatedChain,
            poolId: poolIdLower,
          })
          return cached
        }

        // Try to get pre-calculated value from parent first (e.g., from local data source)
        const preCalculated = getLiquidityPercentChange24hFromParent(poolParent)
        if (preCalculated !== null) {
          getLogger().debug(
            'V3Pool totalLiquidityPercentChange24h: Using pre-calculated value from parent',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              value: preCalculated.value,
            },
          )
          // Cache the pre-calculated value
          setCached(cacheKey, preCalculated, CACHE_TTL.POOL_DATA)
          return preCalculated
        }

        const chainClient = createChainApolloClient(
          validatedChain,
          undefined,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        // Try to get current TVL from parent first (avoid unnecessary query)
        const pool = getPoolFromParent(poolParent)
        let currentTvl = 0
        if (
          pool &&
          typeof pool === 'object' &&
          'totalValueLockedUSD' in pool &&
          pool.totalValueLockedUSD !== undefined &&
          pool.totalValueLockedUSD !== null
        ) {
          // Handle both object format (Amount) and string/number format
          if (
            typeof pool.totalValueLockedUSD === 'object' &&
            pool.totalValueLockedUSD !== null &&
            'value' in pool.totalValueLockedUSD
          ) {
            currentTvl =
              safeParseFloat(
                (pool.totalValueLockedUSD as { value?: number | string }).value?.toString(),
              ) ?? 0
          } else {
            currentTvl = safeParseFloat(pool.totalValueLockedUSD.toString()) ?? 0
          }
        }

        // If not available from parent, fetch from subgraph
        if (currentTvl === 0) {
          const currentPoolResult = await chainClient.query({
            query: GET_POOL_QUERY,
            variables: {
              poolId: poolIdLower,
            },
            fetchPolicy: 'network-only',
          })

          const currentPool = currentPoolResult.data?.pool || pool
          currentTvl =
            currentPool &&
            typeof currentPool === 'object' &&
            'totalValueLockedUSD' in currentPool &&
            currentPool.totalValueLockedUSD !== undefined &&
            currentPool.totalValueLockedUSD !== null
              ? safeParseFloat(currentPool.totalValueLockedUSD.toString()) ?? 0
              : 0
        }

        // Get pool day data for 24h ago
        const dayDataResult = await chainClient.query({
          query: GET_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: 2, // Get last 2 days to find 24h ago
          },
          fetchPolicy: 'network-only',
        })

        const dayData = dayDataResult.data?.poolDayDatas || []
        if (dayData.length < 2) {
          // Not enough historical data
          const result = {
            value: 0,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
          setCached(cacheKey, result, CACHE_TTL.POOL_DATA)
          return result
        }

        // dayData is sorted desc, so [0] is most recent, [1] is 24h ago
        const day24hAgo = dayData[1]
        const tvl24hAgo =
          day24hAgo &&
          typeof day24hAgo === 'object' &&
          'tvlUSD' in day24hAgo &&
          day24hAgo.tvlUSD !== undefined &&
          day24hAgo.tvlUSD !== null
            ? safeParseFloat(day24hAgo.tvlUSD.toString()) ?? 0
            : 0

        if (tvl24hAgo === 0) {
          const result = {
            value: 0,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
          setCached(cacheKey, result, CACHE_TTL.POOL_DATA)
          return result
        }

        const percentChange = ((currentTvl - tvl24hAgo) / tvl24hAgo) * 100
        const result = {
          value: isNaN(percentChange) ? 0 : percentChange,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        }

        // Cache the result
        setCached(cacheKey, result, CACHE_TTL.POOL_DATA)

        return result
      } catch (error) {
        // validatedChain 和 poolIdLower 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError =
          errorMessage.includes('network') ||
          errorMessage.includes('subgraph') ||
          errorMessage.includes('ECONNREFUSED') ||
          errorMessage.includes('timeout') ||
          errorMessage.includes('fetch failed') ||
          errorMessage.includes('Failed to fetch')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug(
            'V3Pool totalLiquidityPercentChange24h: Validation failed, returning 0',
            {
              error: error.message,
              chain: validatedChain,
              poolId: poolIdLower,
            },
          )
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug(
            'V3Pool totalLiquidityPercentChange24h: Subgraph unavailable, returning 0',
            {
              error: errorMessage,
              chain: validatedChain,
              poolId: poolIdLower,
            },
          )
        } else {
          // Non-network errors are actual problems, log as warning (not error to avoid spam)
          getLogger().warn(
            'V3Pool totalLiquidityPercentChange24h: Error calculating, returning 0',
            {
              error: errorMessage,
              chain: validatedChain,
              poolId: poolIdLower,
            },
          )
        }
        return { value: 0, currency: CurrencyEnum.Usd, __typename: GraphQLTypename.Amount }
      }
    },

    /**
     * Calculate cumulative volume for a given duration
     *
     * 缓存策略：
     * - 优先从父对象获取数据（如 localPools.json，特别是 Day duration 的 volume24h）
     * - 检查缓存（避免重复查询）
     * - 如果缓存未命中且父对象无数据，则查询 subgraph
     * - 缓存结果以供后续使用
     */
    cumulativeVolume: async (
      parent: ResolversParentTypes['V3Pool'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext,
    ) => {
      const poolParent = parent as V3PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId) {
        return { value: 0, currency: CurrencyEnum.Usd, __typename: GraphQLTypename.Amount }
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        poolParent,
        graphQLContext,
      )
      const poolIdLower = address.toLowerCase()
      const days = durationToDays(duration)

      try {
        // ✅ 使用统一的缓存键构建函数，确保类型一致性
        const cacheKey = buildV3PoolCacheKey(
          validatedChain,
          poolIdLower,
          `cumulativeVolume:${duration}`,
        )
        const cached = getCached<{
          value: number
          currency: typeof CurrencyEnum.Usd
          __typename: GraphQLTypename.Amount
        }>(cacheKey)
        if (cached) {
          getLogger().debug('V3Pool cumulativeVolume cache HIT', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
          return cached
        }

        // Try to get pre-calculated value from parent first (e.g., from local data source)
        // Note: This works best for Day duration (volume24h), other durations may need subgraph query
        const preCalculated = getCumulativeVolumeFromParent(poolParent, duration)
        if (preCalculated !== null) {
          getLogger().debug('V3Pool cumulativeVolume: Using pre-calculated value from parent', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
            value: preCalculated.value,
          })
          // Cache the pre-calculated value
          setCached(cacheKey, preCalculated, CACHE_TTL.POOL_DATA)
          return preCalculated
        }

        const chainClient = createChainApolloClient(
          validatedChain,
          undefined,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        // For durations less than a day, use hour data
        if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
          const hourResult = await chainClient.query({
            query: GET_POOL_HOUR_DATA_QUERY,
            variables: {
              poolId: poolIdLower,
              hours: duration === HistoryDurationEnum.FiveMinute ? 1 : 24,
            },
            fetchPolicy: 'network-only',
          })

          const hourData = hourResult.data?.poolHourDatas || []
          let totalVolume = 0
          for (const hour of hourData) {
            if (
              hour &&
              typeof hour === 'object' &&
              'volumeUSD' in hour &&
              hour.volumeUSD !== undefined &&
              hour.volumeUSD !== null
            ) {
              const volume = safeParseFloat(hour.volumeUSD.toString())
              if (volume !== null && !isNaN(volume)) {
                totalVolume += volume
              }
            }
          }

          const result = {
            value: isNaN(totalVolume) ? 0 : totalVolume,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }

          // Cache the result
          setCached(cacheKey, result, CACHE_TTL.POOL_DATA)

          return result
        }

        // For longer durations, use day data
        const result = await chainClient.query({
          query: GET_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.poolDayDatas || []

        // Sum up volumeUSD for the duration
        let totalVolume = 0
        for (const day of dayData) {
          if (
            day &&
            typeof day === 'object' &&
            'volumeUSD' in day &&
            day.volumeUSD !== undefined &&
            day.volumeUSD !== null
          ) {
            const volume = safeParseFloat(day.volumeUSD.toString())
            if (volume !== null && !isNaN(volume)) {
              totalVolume += volume
            }
          }
        }

        const finalResult = {
          value: isNaN(totalVolume) ? 0 : totalVolume,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        }

        // Cache the result
        setCached(cacheKey, finalResult, CACHE_TTL.POOL_DATA)

        return finalResult
      } catch (error) {
        // validatedChain 和 poolIdLower 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError =
          errorMessage.includes('network') ||
          errorMessage.includes('subgraph') ||
          errorMessage.includes('ECONNREFUSED') ||
          errorMessage.includes('timeout') ||
          errorMessage.includes('fetch failed') ||
          errorMessage.includes('Failed to fetch')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V3Pool cumulativeVolume: Validation failed, returning 0', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug('V3Pool cumulativeVolume: Subgraph unavailable, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else {
          // Non-network errors are actual problems, log as warning (not error to avoid spam)
          getLogger().warn('V3Pool cumulativeVolume: Error calculating, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        }
        return { value: 0, currency: CurrencyEnum.Usd, __typename: GraphQLTypename.Amount }
      }
    },

    /**
     * Get historical volume as time series
     *
     * 缓存策略：
     * - 优先从父对象获取数据（如 localPools.json）
     * - 检查缓存（避免重复查询）
     * - 如果缓存未命中且父对象无数据，则查询 subgraph
     * - 缓存结果以供后续使用
     */
    historicalVolume: async (
      parent: ResolversParentTypes['V3Pool'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext,
    ) => {
      const poolParent = parent as V3PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId) {
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        poolParent,
        graphQLContext,
      )
      const poolIdLower = address.toLowerCase()
      const days = durationToDays(duration)
      const cacheKey = buildV3PoolCacheKey(
        validatedChain,
        poolIdLower,
        `historicalVolume:${duration}`,
      )

      try {
        const cached = getCached<Array<ResolversParentTypes['TimestampedAmount']>>(cacheKey)
        if (cached && Array.isArray(cached) && cached.length > 0) {
          getLogger().debug('V3Pool historicalVolume cache HIT', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
            count: cached.length,
          })
          return cached
        }

        // ✅ 优先级 2: 本地闭环（parent / historicalPoolVolume.json / getLocalPool）
        const localVolume = resolveV3PoolHistoricalVolumeFromLocal(
          poolParent,
          poolIdLower,
          validatedChain,
          days,
          duration,
        )
        if (localVolume && localVolume.length > 0) {
          getLogger().debug('V3Pool historicalVolume: Using local data', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
            count: localVolume.length,
          })
          setCached(cacheKey, localVolume, CACHE_TTL.POOL_DATA)
          return localVolume
        }

        if (isLocalDataOnlyMode()) {
          getLogger().debug(
            'V3Pool historicalVolume: USE_LOCAL_ONLY and no local series, returning empty array',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              duration,
            },
          )
          return []
        }

        // ✅ 优先级 3: 从 subgraph 查询
        const chainClient = createChainApolloClient(
          validatedChain,
          undefined,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        // 1D volume chart uses hourly buckets (same as official); DAY must not use a single poolDayData point.
        if (poolHistoricalVolumeUsesHourBuckets(duration)) {
          const result = await chainClient.query({
            query: GET_POOL_HOUR_DATA_QUERY,
            variables: {
              poolId: poolIdLower,
              hours: duration === HistoryDurationEnum.FiveMinute ? 1 : 24,
            },
            fetchPolicy: 'network-only',
          })

          const hourData = result.data?.poolHourDatas || []
          const mappedData = hourData
            .reverse() // Sort chronologically
            .map(
              (
                hour:
                  | { periodStartUnix?: number | string; volumeUSD?: number | string }
                  | undefined
                  | null,
              ) => {
                const hourTimestamp =
                  hour &&
                  typeof hour === 'object' &&
                  'periodStartUnix' in hour &&
                  hour.periodStartUnix !== undefined &&
                  hour.periodStartUnix !== null
                    ? typeof hour.periodStartUnix === 'number'
                      ? Math.floor(hour.periodStartUnix)
                      : parseInt(hour.periodStartUnix.toString(), 10)
                    : 0
                const hourValue =
                  hour &&
                  typeof hour === 'object' &&
                  'volumeUSD' in hour &&
                  hour.volumeUSD !== undefined &&
                  hour.volumeUSD !== null
                    ? safeParseFloat(hour.volumeUSD.toString()) ?? 0
                    : 0
                return {
                  id: `${poolIdLower}_${hourTimestamp}_${hourValue}`,
                  timestamp: isNaN(hourTimestamp) ? 0 : hourTimestamp,
                  value: isNaN(hourValue) ? 0 : hourValue,
                  currency: CurrencyEnum.Usd,
                  __typename: GraphQLTypename.TimestampedAmount,
                } as ResolversParentTypes['TimestampedAmount']
              },
            )
            .filter(
              (item: ResolversParentTypes['TimestampedAmount']) =>
                item.timestamp > 0 && item.value >= 0,
            )

          // Cache the result
          if (mappedData.length > 0) {
            setCached(cacheKey, mappedData, CACHE_TTL.POOL_DATA)
            return mappedData
          }

          const synthesizedAfterSubgraph = resolveV3PoolHistoricalVolumeFromLocal(
            poolParent,
            poolIdLower,
            validatedChain,
            days,
            duration,
          )
          if (synthesizedAfterSubgraph && synthesizedAfterSubgraph.length > 0) {
            getLogger().debug(
              'V3Pool historicalVolume: Using local synthesis after empty subgraph result',
              {
                chain: validatedChain,
                poolId: poolIdLower,
                duration,
                count: synthesizedAfterSubgraph.length,
              },
            )
            setCached(cacheKey, synthesizedAfterSubgraph, CACHE_TTL.POOL_DATA)
            return synthesizedAfterSubgraph
          }

          getLogger().debug(
            'V3Pool historicalVolume: Using empty subgraph result, returning empty array',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              duration,
            },
          )
          return []
        }

        // For longer durations, use day data
        const result = await chainClient.query({
          query: GET_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.poolDayDatas || []
        const mappedData = dayData
          .reverse() // Sort chronologically
          .map(
            (day: { date?: number | string; volumeUSD?: number | string } | undefined | null) => {
              const dayTimestamp =
                day &&
                typeof day === 'object' &&
                'date' in day &&
                day.date !== undefined &&
                day.date !== null
                  ? typeof day.date === 'number'
                    ? Math.floor(day.date)
                    : parseInt(day.date.toString(), 10)
                  : 0
              const dayValue =
                day &&
                typeof day === 'object' &&
                'volumeUSD' in day &&
                day.volumeUSD !== undefined &&
                day.volumeUSD !== null
                  ? safeParseFloat(day.volumeUSD.toString()) ?? 0
                  : 0
              return {
                id: `${poolIdLower}_${dayTimestamp}_${dayValue}`,
                timestamp: isNaN(dayTimestamp) ? 0 : dayTimestamp,
                value: isNaN(dayValue) ? 0 : dayValue,
                currency: CurrencyEnum.Usd,
                __typename: GraphQLTypename.TimestampedAmount,
              } as ResolversParentTypes['TimestampedAmount']
            },
          )
          .filter(
            (item: ResolversParentTypes['TimestampedAmount']) =>
              item.timestamp > 0 && item.value >= 0,
          )

        // Cache the result
        if (mappedData.length > 0) {
          setCached(cacheKey, mappedData, CACHE_TTL.POOL_DATA)
          return mappedData
        }

        const synthesizedDayData = resolveV3PoolHistoricalVolumeFromLocal(
          poolParent,
          poolIdLower,
          validatedChain,
          days,
          duration,
        )
        if (synthesizedDayData && synthesizedDayData.length > 0) {
          getLogger().debug(
            'V3Pool historicalVolume: Using local synthesis after empty subgraph day data',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              duration,
              count: synthesizedDayData.length,
            },
          )
          setCached(cacheKey, synthesizedDayData, CACHE_TTL.POOL_DATA)
          return synthesizedDayData
        }

        return mappedData
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)

        try {
          const chainId = getChainId(validatedChain)
          const localPool = chainId ? getLocalPool(chainId, poolIdLower) : null
          if (
            localPool?.historicalVolume &&
            Array.isArray(localPool.historicalVolume) &&
            localPool.historicalVolume.length > 0
          ) {
            const mappedVolume = mapPoolHistoricalVolumeRowsToTimestampedAmounts(
              poolIdLower,
              localPool.historicalVolume,
            )
            if (mappedVolume.length > 0) {
              getLogger().debug(
                'V3Pool historicalVolume: Using local data fallback after subgraph error',
                {
                  chain: validatedChain,
                  poolId: poolIdLower,
                  duration,
                  count: mappedVolume.length,
                },
              )
              setCached(cacheKey, mappedVolume, CACHE_TTL.POOL_DATA)
              return mappedVolume
            }
          }
        } catch {
          // ignore local fallback errors
        }

        const synthesizedVolume = resolveV3PoolHistoricalVolumeFromLocal(
          poolParent,
          poolIdLower,
          validatedChain,
          days,
          duration,
        )
        if (synthesizedVolume && synthesizedVolume.length > 0) {
          getLogger().debug(
            'V3Pool historicalVolume: Using volume24h synthesis after subgraph error',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              duration,
              count: synthesizedVolume.length,
            },
          )
          setCached(cacheKey, synthesizedVolume, CACHE_TTL.POOL_DATA)
          return synthesizedVolume
        }

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V3Pool historicalVolume: Validation failed, returning empty array', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else if (isLikelyV3HistoricalVolumeSubgraphOrTransportError(errorMessage)) {
          getLogger().debug(
            'V3Pool historicalVolume: Subgraph unavailable, returning empty array',
            {
              error: errorMessage,
              chain: validatedChain,
              poolId: poolIdLower,
              duration,
            },
          )
        } else {
          getLogger().warn('V3Pool historicalVolume: Error fetching data, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        }
        return []
      }
    },

    /**
     * Get price history as time series
     */
    priceHistory: async (
      parent: ResolversParentTypes['V3Pool'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext,
    ) => {
      const poolParent = parent as V3PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId) {
        return []
      }

      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        poolParent,
        graphQLContext,
      )
      const poolIdLower = address.toLowerCase()
      const days = durationToDays(duration)
      const cacheKey = CacheKeys.v3PoolPriceHistory({
        chain: validatedChain,
        address: poolIdLower,
        duration,
      })

      try {
        const cached = getCached<Array<ResolversParentTypes['TimestampedPoolPrice']>>(cacheKey)
        if (cached && Array.isArray(cached) && cached.length > 0) {
          getLogger().debug('V3Pool priceHistory cache HIT', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
            count: cached.length,
          })
          return cached
        }

        const localPrices = resolveV3PoolPriceHistoryFromLocal(
          poolParent,
          poolIdLower,
          validatedChain,
          days,
          duration,
        )
        if (localPrices && localPrices.length > 0) {
          getLogger().debug('V3Pool priceHistory: Using local data', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
            count: localPrices.length,
          })
          setCached(cacheKey, localPrices, CACHE_TTL.POOL_DATA)
          return localPrices
        }

        if (isLocalDataOnlyMode()) {
          getLogger().debug(
            'V3Pool priceHistory: USE_LOCAL_ONLY and no local series, returning empty array',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              duration,
            },
          )
          return []
        }

        const chainClient = createChainApolloClient(
          validatedChain,
          undefined,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
          const result = await chainClient.query({
            query: GET_POOL_HOUR_DATA_QUERY,
            variables: {
              poolId: poolIdLower,
              hours: duration === HistoryDurationEnum.FiveMinute ? 1 : 24,
            },
            fetchPolicy: 'network-only',
          })

          const hourData = result.data?.poolHourDatas || []
          const mappedPrices = mapV3PoolSubgraphHourDayRowsToPriceHistory(
            poolIdLower,
            hourData,
            poolParent,
            'periodStartUnix',
          )
          if (mappedPrices.length > 0) {
            setCached(cacheKey, mappedPrices, CACHE_TTL.POOL_DATA)
            return mappedPrices
          }

          const localAfterSubgraph = resolveV3PoolPriceHistoryFromLocal(
            poolParent,
            poolIdLower,
            validatedChain,
            days,
            duration,
          )
          if (localAfterSubgraph && localAfterSubgraph.length > 0) {
            setCached(cacheKey, localAfterSubgraph, CACHE_TTL.POOL_DATA)
            return localAfterSubgraph
          }

          const spotAfterSubgraph = resolveV3PoolPriceHistoryFromSpot(
            poolParent,
            poolIdLower,
            validatedChain,
            duration,
            days,
          )
          if (spotAfterSubgraph && spotAfterSubgraph.length > 0) {
            getLogger().debug(
              'V3Pool priceHistory: Using local spot price synthesis after empty subgraph hour data',
              {
                chain: validatedChain,
                poolId: poolIdLower,
                duration,
                count: spotAfterSubgraph.length,
              },
            )
            setCached(cacheKey, spotAfterSubgraph, CACHE_TTL.POOL_DATA)
            return spotAfterSubgraph
          }

          return mappedPrices
        }

        const result = await chainClient.query({
          query: GET_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.poolDayDatas || []
        const mappedPrices = mapV3PoolSubgraphHourDayRowsToPriceHistory(
          poolIdLower,
          dayData,
          poolParent,
          'date',
        )
        if (mappedPrices.length > 0) {
          setCached(cacheKey, mappedPrices, CACHE_TTL.POOL_DATA)
          return mappedPrices
        }

        const localAfterSubgraphDay = resolveV3PoolPriceHistoryFromLocal(
          poolParent,
          poolIdLower,
          validatedChain,
          days,
          duration,
        )
        if (localAfterSubgraphDay && localAfterSubgraphDay.length > 0) {
          setCached(cacheKey, localAfterSubgraphDay, CACHE_TTL.POOL_DATA)
          return localAfterSubgraphDay
        }

        const spotAfterSubgraphDay = resolveV3PoolPriceHistoryFromSpot(
          poolParent,
          poolIdLower,
          validatedChain,
          duration,
          days,
        )
        if (spotAfterSubgraphDay && spotAfterSubgraphDay.length > 0) {
          getLogger().debug(
            'V3Pool priceHistory: Using local spot price synthesis after empty subgraph day data',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              duration,
              count: spotAfterSubgraphDay.length,
            },
          )
          setCached(cacheKey, spotAfterSubgraphDay, CACHE_TTL.POOL_DATA)
          return spotAfterSubgraphDay
        }

        return mappedPrices
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)

        try {
          const localPrices = resolveV3PoolPriceHistoryFromLocal(
            poolParent,
            poolIdLower,
            validatedChain,
            days,
            duration,
          )
          if (localPrices && localPrices.length > 0) {
            getLogger().debug(
              'V3Pool priceHistory: Using local data fallback after subgraph error',
              {
                chain: validatedChain,
                poolId: poolIdLower,
                duration,
                count: localPrices.length,
              },
            )
            setCached(cacheKey, localPrices, CACHE_TTL.POOL_DATA)
            return localPrices
          }

          const spotPrices = resolveV3PoolPriceHistoryFromSpot(
            poolParent,
            poolIdLower,
            validatedChain,
            duration,
            days,
          )
          if (spotPrices && spotPrices.length > 0) {
            getLogger().debug(
              'V3Pool priceHistory: Using local spot price synthesis after subgraph error',
              {
                chain: validatedChain,
                poolId: poolIdLower,
                duration,
                count: spotPrices.length,
              },
            )
            setCached(cacheKey, spotPrices, CACHE_TTL.POOL_DATA)
            return spotPrices
          }
        } catch {
          // ignore local fallback errors
        }

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V3Pool priceHistory: Validation failed, returning empty array', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else if (isLikelyV3HistoricalVolumeSubgraphOrTransportError(errorMessage)) {
          getLogger().debug('V3Pool priceHistory: Subgraph unavailable, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else {
          getLogger().warn('V3Pool priceHistory: Error fetching data, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        }
        return []
      }
    },

    /**
     * Get pool transactions (merge Swap, Mint, Burn)
     * Supports orderBy, asc, after for sortable pagination (WEB-3706)
     */
    transactions: async (
      parent: ResolversParentTypes['V3Pool'],
      {
        first,
        timestampCursor,
        orderBy,
        asc,
        after,
      }: {
        first: number
        timestampCursor?: number
        orderBy?: string | null
        asc?: boolean | null
        after?: string | null
      },
      graphQLContext: GraphQLContext,
    ) => {
      const poolParent = parent as V3PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId) {
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        poolParent,
        graphQLContext,
      )
      const poolIdLower = address.toLowerCase()
      const { token0: token0Address, token1: token1Address } =
        getPoolTokenAddressesForLocalTransactions(poolParent)
      const txOptions = {
        first: first > 0 ? first : 0,
        timestampCursor,
        orderBy: orderBy ?? undefined,
        asc: asc ?? undefined,
        after: after ?? undefined,
      }

      const localTransactions = await fetchPoolTransactionsFromLocalData(
        validatedChain,
        poolIdLower,
        ProtocolVersionEnum.V3,
        txOptions,
        token0Address,
        token1Address,
      )
      if (localTransactions.length > 0) {
        getLogger().debug('V3Pool transactions: Using local data', {
          chain: validatedChain,
          poolId: poolIdLower,
          count: localTransactions.length,
        })
        return localTransactions
      }

      try {
        const chainClient = createChainApolloClient(
          validatedChain,
          undefined,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        // Fetch all transaction types in parallel using Promise.allSettled for graceful error handling
        // This allows partial success: if one query fails, others can still succeed
        // Note: GraphQL queries require skip parameter (required by subgraph schema)
        // We use timestampCursor for client-side filtering after fetching data
        // So we always pass skip: 0 and filter by timestampCursor in the application layer
        const [swapsResult, mintsResult, burnsResult] = await Promise.allSettled([
          chainClient.query({
            query: GET_POOL_SWAPS_QUERY,
            variables: {
              poolId: poolIdLower,
              first: first > 0 ? first * 3 : 0,
              skip: 0, // Required by query schema, always start from beginning
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
          chainClient.query({
            query: GET_POOL_MINTS_QUERY,
            variables: {
              poolId: poolIdLower,
              first: first > 0 ? first * 3 : 0,
              skip: 0, // Required by query schema, always start from beginning
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
          chainClient.query({
            query: GET_POOL_BURNS_QUERY,
            variables: {
              poolId: poolIdLower,
              first: first > 0 ? first * 3 : 0,
              skip: 0, // Required by query schema, always start from beginning
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
        ])

        const pool = getPoolFromParent(poolParent)
        const poolData = pool || poolParent

        // Process results with graceful error handling
        // Extract successful results and log errors for failed queries
        let swaps: Array<ReturnType<typeof transformV3V4Swap>> = []
        let mints: Array<ReturnType<typeof transformV3Mint>> = []
        let burns: Array<ReturnType<typeof transformV3Burn>> = []

        // Process swaps result
        if (swapsResult.status === 'fulfilled') {
          if (swapsResult.value.errors && swapsResult.value.errors.length > 0) {
            getLogger().debug('V3Pool transactions: GraphQL errors fetching swaps', {
              chain: validatedChain,
              poolId,
              errors: swapsResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          swaps = (swapsResult.value.data?.swaps || []).map((swap: Record<string, unknown>) => {
            const swapData = { ...swap, pool: poolData } as unknown as SubgraphV3V4Swap
            return transformV3V4Swap(swapData, validatedChain, ProtocolVersionEnum.V3)
          })
        } else {
          const errorMessage =
            swapsResult.reason instanceof Error
              ? swapsResult.reason.message
              : String(swapsResult.reason)
          getLogger().debug('V3Pool transactions: Failed to fetch swaps', {
            chain: validatedChain,
            poolId: poolIdLower,
            error: errorMessage,
          })
        }

        // Process mints result
        if (mintsResult.status === 'fulfilled') {
          if (mintsResult.value.errors && mintsResult.value.errors.length > 0) {
            getLogger().debug('V3Pool transactions: GraphQL errors fetching mints', {
              chain: validatedChain,
              poolId: poolIdLower,
              errors: mintsResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          mints = (mintsResult.value.data?.mints || []).map((mint: Record<string, unknown>) => {
            const mintData = { ...mint, pool: poolData } as unknown as SubgraphV3Mint
            return transformV3Mint(mintData, validatedChain)
          })
        } else {
          const errorMessage =
            mintsResult.reason instanceof Error
              ? mintsResult.reason.message
              : String(mintsResult.reason)
          getLogger().debug('V3Pool transactions: Failed to fetch mints', {
            chain: validatedChain,
            poolId: poolIdLower,
            error: errorMessage,
          })
        }

        // Process burns result
        if (burnsResult.status === 'fulfilled') {
          if (burnsResult.value.errors && burnsResult.value.errors.length > 0) {
            getLogger().debug('V3Pool transactions: GraphQL errors fetching burns', {
              chain: validatedChain,
              poolId: poolIdLower,
              errors: burnsResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          burns = (burnsResult.value.data?.burns || []).map((burn: Record<string, unknown>) => {
            const burnData = { ...burn, pool: poolData } as unknown as SubgraphV3Burn
            return transformV3Burn(burnData, validatedChain)
          })
        } else {
          const errorMessage =
            burnsResult.reason instanceof Error
              ? burnsResult.reason.message
              : String(burnsResult.reason)
          getLogger().debug('V3Pool transactions: Failed to fetch burns', {
            chain: validatedChain,
            poolId: poolIdLower,
            error: errorMessage,
          })
        }

        const allTransactions = [...swaps, ...mints, ...burns]

        // Remove duplicates by ID
        const uniqueTransactions = Array.from(
          new Map(allTransactions.map((tx) => [tx.id, tx])).values(),
        )

        const orderByVal = (orderBy as string) ?? PoolTransactionSortableFieldEnum.Timestamp
        const ascVal = asc ?? false

        // Use filterSortAndTake when after cursor or non-default sort
        if (after || orderByVal !== PoolTransactionSortableFieldEnum.Timestamp || ascVal) {
          return filterSortAndTake(
            uniqueTransactions,
            orderByVal,
            ascVal,
            after ?? null,
            first > 0 ? first : 0,
          )
        }

        // Backward compat: timestamp-based pagination (orderBy=TIMESTAMP, asc=false)
        const sorted = uniqueTransactions
          .filter((tx: { timestamp?: number } | undefined | null) => {
            if (!tx) {
              return false
            }
            if (!timestampCursor) {
              return true
            }
            return tx.timestamp !== undefined && tx.timestamp < timestampCursor
          })
          .sort(
            (
              a: { timestamp?: number } | undefined | null,
              b: { timestamp?: number } | undefined | null,
            ) => {
              const aTime = a?.timestamp ?? 0
              const bTime = b?.timestamp ?? 0
              return bTime - aTime
            },
          )
          .slice(0, first > 0 ? first : 0)

        if (sorted.length > 0) {
          return sorted
        }

        const fallbackLocal = await fetchPoolTransactionsFromLocalData(
          validatedChain,
          poolIdLower,
          ProtocolVersionEnum.V3,
          txOptions,
          token0Address,
          token1Address,
        )
        if (fallbackLocal.length > 0) {
          getLogger().debug('V3Pool transactions: Using local data after empty subgraph result', {
            chain: validatedChain,
            poolId: poolIdLower,
            count: fallbackLocal.length,
          })
          return fallbackLocal
        }

        return sorted
      } catch (error) {
        // validatedChain 和 poolIdLower 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError =
          errorMessage.includes('network') ||
          errorMessage.includes('subgraph') ||
          errorMessage.includes('ECONNREFUSED') ||
          errorMessage.includes('timeout') ||
          errorMessage.includes('fetch failed') ||
          errorMessage.includes('Failed to fetch') ||
          errorMessage.includes('GraphQL error')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V3Pool transactions: Validation failed, returning empty array', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
          })
        } else if (isNetworkError) {
          getLogger().debug('V3Pool transactions: Subgraph unavailable, trying local data', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
          })
        } else {
          getLogger().warn('V3Pool transactions: Error fetching transactions, trying local data', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            errorType: error instanceof Error ? error.constructor.name : typeof error,
          })
        }

        const fallbackLocal = await fetchPoolTransactionsFromLocalData(
          validatedChain,
          poolIdLower,
          ProtocolVersionEnum.V3,
          txOptions,
          token0Address,
          token1Address,
        )
        if (fallbackLocal.length > 0) {
          getLogger().debug('V3Pool transactions: Using local data after subgraph error', {
            chain: validatedChain,
            poolId: poolIdLower,
            count: fallbackLocal.length,
          })
          return fallbackLocal
        }

        return []
      }
    },

    /**
     * Get pool ticks (for liquidity visualization)
     * 与 schema V3Pool.ticks(skip: Int, first: Int): [V3PoolTick] 参数与类型一致。
     * 优先从本地数据获取，无则回退到 subgraph。
     */
    ticks: async (
      parent: ResolversParentTypes['V3Pool'],
      { skip, first }: { skip?: number; first?: number },
      graphQLContext: GraphQLContext,
    ) => {
      const poolParent = parent as V3PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId) {
        return []
      }

      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        poolParent,
        graphQLContext,
      )
      const poolIdLower = address.toLowerCase()
      const skipNum = skip ?? 0
      const firstNum = first ?? 100

      // ✅ 优先从本地数据获取（与 schema 参数 skip/first 一致）
      const chainIdNum = getChainId(validatedChain) as number
      const localTicks = getLocalPoolTicks(chainIdNum, poolIdLower)
      if (localTicks && localTicks.length > 0) {
        const sliced = localTicks.slice(skipNum, skipNum + firstNum)
        return sliced.map((t) => ({
          id: t.id,
          tickIdx: t.tickIdx,
          liquidityGross: t.liquidityGross,
          liquidityNet: t.liquidityNet,
          price0: t.price0,
          price1: t.price1,
          __typename: GraphQLTypename.V3PoolTick,
        }))
      }

      // ✅ 其次从 LAYER2 缓存读取（补齐：此前 subgraph 超时后 RPC 成功已写入缓存）
      const ticksCacheKey = CacheKeys.v3PoolTicks({
        chain: validatedChain,
        address: poolIdLower,
        skip: skipNum,
        first: firstNum,
      })
      const cachedTicks = getCached<
        Array<{
          id: string
          tickIdx: number | null
          liquidityGross: string
          liquidityNet: string
          price0: string
          price1: string
          __typename?: string
        }>
      >(ticksCacheKey)
      if (cachedTicks && cachedTicks.length > 0) {
        return cachedTicks.map((t) => ({
          ...t,
          __typename: GraphQLTypename.V3PoolTick,
        }))
      }

      // Optional longer timeout for ticks-only subgraph query (slow gateway / mobile)
      let ticksTimeoutMs: number | undefined
      const globalTicksTo = process.env.SUBGRAPH_TICKS_QUERY_TIMEOUT_MS
      const parsedGlobal = globalTicksTo ? parseInt(globalTicksTo, 10) : NaN
      if (Number.isFinite(parsedGlobal) && parsedGlobal > 0) {
        ticksTimeoutMs = parsedGlobal
      } else if (chainIdNum === 56) {
        const bnbTo = process.env.SUBGRAPH_TICKS_TIMEOUT_BNB
        const parsedBnb = bnbTo ? parseInt(bnbTo, 10) : NaN
        if (Number.isFinite(parsedBnb) && parsedBnb > 0) {
          ticksTimeoutMs = parsedBnb
        }
      }
      const clientOptions = {
        ...getChainApolloClientOptionsFromContext(graphQLContext),
        ...(ticksTimeoutMs != null ? { queryTimeout: ticksTimeoutMs } : {}),
      }

      try {
        const chainClient = createChainApolloClient(validatedChain, undefined, clientOptions)
        const result = await chainClient.query({
          query: GET_POOL_TICKS_QUERY,
          variables: {
            poolId: poolIdLower,
            first: firstNum,
            skip: skipNum,
          },
          fetchPolicy: 'network-only',
        })

        const ticks = result.data?.ticks || []
        const mapped = ticks.map(
          (
            tick:
              | {
                  id?: string
                  tickIdx?: number | string
                  liquidityGross?: number | string
                  liquidityNet?: number | string
                  price0?: number | string
                  price1?: number | string
                }
              | undefined
              | null,
          ) => {
            let tickIdx: number | null = null
            if (tick?.tickIdx !== undefined && tick.tickIdx !== null) {
              const parsed =
                typeof tick.tickIdx === 'number'
                  ? tick.tickIdx
                  : parseInt(tick.tickIdx.toString(), 10)
              tickIdx = isNaN(parsed) ? null : parsed
            }
            const tickId =
              tick?.id ||
              (tickIdx !== null
                ? `v3Tick:${poolIdLower}:${tickIdx}`
                : `v3Tick:${poolIdLower}:${getCurrentTimestamp()}`)
            return {
              id: tickId,
              tickIdx,
              liquidityGross: tick?.liquidityGross?.toString() || '0',
              liquidityNet: tick?.liquidityNet?.toString() || '0',
              price0: tick?.price0?.toString() || '0',
              price1: tick?.price1?.toString() || '0',
              __typename: GraphQLTypename.V3PoolTick,
            }
          },
        )
        setCached(ticksCacheKey, mapped, getTTLByKeySync(ticksCacheKey))
        return mapped
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error)
        const isTimeoutOrNetwork =
          /timeout|aborted|abort|network|ECONNREFUSED|ECONNRESET|ETIMEDOUT|Failed to fetch|fetch failed/i.test(
            errMsg,
          )

        // RPC fallback when subgraph times out or has network issues (e.g. BNB)
        if (isTimeoutOrNetwork) {
          try {
            const rpcTicks = await fetchV3PoolTicksFromRpc(
              validatedChain,
              poolIdLower,
              skipNum,
              firstNum,
            )
            if (rpcTicks && rpcTicks.length > 0) {
              getLogger().debug('V3Pool ticks: Subgraph failed, using RPC fallback', {
                chain: validatedChain,
                poolId: poolIdLower,
                count: rpcTicks.length,
              })
              const rpcMapped = rpcTicks.map((t) => ({
                ...t,
                __typename: GraphQLTypename.V3PoolTick,
              }))
              setCached(ticksCacheKey, rpcMapped, getTTLByKeySync(ticksCacheKey))
              return rpcMapped
            }
          } catch (rpcErr) {
            getLogger().debug('V3Pool ticks: RPC fallback also failed', {
              chain: validatedChain,
              poolId: poolIdLower,
              error: rpcErr instanceof Error ? rpcErr.message : String(rpcErr),
            })
          }
        }

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().error(`Error fetching pool ticks: Validation failed (${errMsg})`, {
            chain: validatedChain,
            poolId: poolIdLower,
          })
        } else if (isTimeoutOrNetwork) {
          // Expected under slow subgraph / no RPC data for skip window; avoid error-level noise in dev logs
          getLogger().warn(
            'V3Pool ticks: subgraph timed out or unreachable; empty after local/cache/RPC',
            {
              chain: validatedChain,
              poolId: poolIdLower,
              detail: errMsg,
            },
          )
        } else {
          getLogger().error(`Error fetching pool ticks: ${errMsg}`, {
            chain: validatedChain,
            poolId: poolIdLower,
          })
        }
        return []
      }
    },
  },
}
