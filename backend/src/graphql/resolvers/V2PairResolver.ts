/**
 * V2Pair Resolver
 *
 * Resolves V2Pair queries by fetching data from V2 subgraph and transforming it
 * to match the frontend's expected schema format.
 *
 * V2Pair implements IPool interface and provides:
 * - Basic pair information (id, address, chain, protocolVersion)
 * - Token information (token0, token1, token0Supply, token1Supply)
 * - Liquidity metrics (totalLiquidity, totalLiquidityPercentChange24h)
 * - Volume data (cumulativeVolume, historicalVolume)
 * - Price history (priceHistory)
 * - Transaction history (transactions)
 */

import { resolveV2PairDayHumanPricesFromSubgraphRow } from '@laotl5342/subgraph-math'
import { getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'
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
  type PoolTransactionSortableField,
} from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { getChainApolloClientOptionsFromContext } from '../chainApolloClientOptionsFromContext.js'
import { createChainApolloClient, getChainId } from '../client.js'
import { BACKEND_MIN_USABLE_SUBGRAPH_POOL_PRICE } from '../constants/minUsableSubgraphPoolPrice.js'
import {
  GET_V2_PAIR_BURNS_QUERY,
  GET_V2_PAIR_DAY_DATA_QUERY,
  GET_V2_PAIR_MINTS_QUERY,
  GET_V2_PAIR_QUERY,
  GET_V2_PAIR_SWAPS_QUERY,
} from '../queries/poolQueries.js'
import type { GraphQLContext } from '../server.js'
import { getLocalPool, getLocalPoolHistoricalVolume } from '../services/localDataService.js'
import {
  transformV2Burn,
  transformV2Mint,
  transformV2Swap,
  type SubgraphPairOrPool,
  type SubgraphV2Burn,
  type SubgraphV2Mint,
  type SubgraphV2Swap,
} from '../services/transactionsService.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { CACHE_TTL, getTTLByKeySync } from '../utils/CacheTTL.js'
import { safeParseFloat } from '../utils/cleanup.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { buildNestedPoolTokenParent } from '../utils/graphqlTokenParent.js'
import {
  extractPoolVolume24hUsd,
  sliceHistoricalSeriesByUnixDays,
  synthesizePoolHistoricalVolumeFromVolume24h,
} from '../utils/poolHistoricalSeriesFallback.js'
import { filterSortAndTake } from '../utils/poolTransactionCursor.js'
import { extractPlausiblePoolDayVolumeUsd } from '../utils/poolVolumeUsd.js'
import { AddressValidator } from '../utils/validation.js'
/**
 * TTL for V2Pair 字段级键（与 CacheTTL.getTTLByKeySync 中 v2Pair* 前缀一致）
 */
function ttlV2PairFieldCache(cacheKey: string): number {
  return getTTLByKeySync(cacheKey) ?? CACHE_TTL.V2_PAIR_FIELD
}

/**
 * Type definitions for V2Pair resolver
 */
export interface V2PairParent {
  id?: string
  pair?: {
    id?: string
    [key: string]: unknown
  }
  token0?: {
    id?: string
    symbol?: string
    name?: string
    decimals?: number | string
    [key: string]: unknown
  }
  token1?: {
    id?: string
    symbol?: string
    name?: string
    decimals?: number | string
    [key: string]: unknown
  }
  reserve0?: string | number
  reserve1?: string | number
  reserveUSD?: string | number
  createdAtTimestamp?: number | string
  txCount?: number | string
  _localData?: {
    token0?: LocalTokenDataSource
    token1?: LocalTokenDataSource
    [key: string]: unknown
  }
  [key: string]: unknown
}

/**
 * Calculate duration in days for HistoryDuration enum
 *
 * @param duration - HistoryDuration enum value
 * @returns Number of days for the duration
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
 * Resolve V2Pair ID field
 * Extracts ID from parent object, supporting both direct ID and nested pair.id
 *
 * @param parent - V2Pair parent object
 * @returns Pair ID string
 */
export function resolveV2PairId(parent: V2PairParent | undefined | null): string {
  if (!parent) {
    return ''
  }
  const pairId = (parent as { pair?: { id?: string } }).pair?.id || parent.id
  if (pairId && typeof pairId === 'string') {
    return pairId
  }
  return ''
}

/**
 * Get 42-char address from V2Pair parent (与 V4 pool.poolId 优先级模式一致)
 * V2/V3 使用 address (42-char)，优先从 parent.address / pair.address 获取，再 fallback 到 pair.id / parent.id
 *
 * @param parent - V2Pair parent object
 * @returns 42-char address if valid, otherwise best-effort string (e.g. pair.id / parent.id)
 */
export function getAddressFromV2PairParent(parent: V2PairParent | undefined | null): string {
  if (!parent) {
    return ''
  }
  const pair = (parent as { pair?: { id?: string; address?: string } }).pair
  const directAddress = (parent as { address?: string }).address
  const pairAddress =
    pair && typeof pair === 'object' && 'address' in pair
      ? (pair as { address?: string }).address
      : undefined
  const pairId = pair?.id || (parent as { id?: string }).id
  const candidate = directAddress ?? pairAddress ?? pairId
  if (candidate && typeof candidate === 'string') {
    const sanitized =
      AddressValidator.sanitizePool(candidate, 'V2') || AddressValidator.sanitize(candidate)
    if (sanitized) {
      return sanitized
    }
    return candidate
  }
  return ''
}

/**
 * Get chain and address from GraphQLContext and parent
 * Priority: GraphQLContext > parent.chain/parent.address > defaults
 *
 * @param parent - V2Pair parent object
 * @param graphQLContext - GraphQL context object
 * @returns Object with validated chain and address
 */
export function getChainAndAddressFromContext(
  parent: V2PairParent | undefined | null,
  graphQLContext: GraphQLContext,
): { chain: Chain; address: string } {
  // ✅ 优先级 1: 从 GraphQLContext 获取（cacheDataSource 缺失时仅用 parent / 默认链）
  const contextChain = graphQLContext?.cacheDataSource?.chain
  const address =
    getAddressFromV2PairParent(parent) ||
    resolveV2PairId(parent) ||
    (parent as { address?: string })?.address ||
    ''

  // ✅ 优先级 2: 从 parent 获取 chain
  const parentChain = (parent as { chain?: Chain })?.chain

  // ✅ 确定使用的 chain
  const chainValue = contextChain || parentChain || ChainEnum.Ethereum

  try {
    const validatedChain = AddressValidator.validateChain(
      typeof chainValue === 'string' ? chainValue : (chainValue as Chain),
      'chain',
    )
    return { chain: validatedChain, address }
  } catch (error) {
    getLogger().warn('V2PairResolver: Invalid chain, defaulting to ETHEREUM', {
      chain: chainValue,
      error,
    })
    return { chain: ChainEnum.Ethereum, address }
  }
}

/**
 * Extract pair object from parent
 * Handles both direct pair data and nested pair wrapper
 *
 * @param parent - V2Pair parent object
 * @returns Pair object or parent itself
 */
export function getPairFromParent(parent: V2PairParent | undefined | null): V2PairParent | null {
  if (!parent) {
    return null
  }
  const pair = (parent as { pair?: V2PairParent }).pair
  return pair || parent
}

/**
 * Get totalValueLockedUSD from parent object
 * Checks multiple possible locations in the parent structure
 *
 * @param parent - V2Pair parent object
 * @returns TVL value as number, or null if not found
 */
export function getTvlFromParent(parent: V2PairParent | undefined | null): number | null {
  if (!parent) {
    return null
  }

  const pair = getPairFromParent(parent)
  if (!pair || typeof pair !== 'object') {
    return null
  }

  // Check direct totalValueLockedUSD field
  if (
    'totalValueLockedUSD' in pair &&
    pair.totalValueLockedUSD !== undefined &&
    pair.totalValueLockedUSD !== null
  ) {
    const tvl = safeParseFloat(pair.totalValueLockedUSD.toString())
    if (tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl > 0) {
      return tvl
    }
  }

  // Check totalLiquidity field (Amount object format)
  if (
    'totalLiquidity' in pair &&
    pair.totalLiquidity !== undefined &&
    pair.totalLiquidity !== null
  ) {
    const liquidity = pair.totalLiquidity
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
    'totalLiquidityAmount' in pair &&
    pair.totalLiquidityAmount !== undefined &&
    pair.totalLiquidityAmount !== null
  ) {
    const totalLiquidityAmount = pair.totalLiquidityAmount as {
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

  // Fallback to reserveUSD (V2 specific field)
  if ('reserveUSD' in pair && pair.reserveUSD !== undefined && pair.reserveUSD !== null) {
    const tvl = safeParseFloat(pair.reserveUSD.toString())
    if (tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl > 0) {
      return tvl
    }
  }

  return null
}

/**
 * Get totalLiquidityPercentChange24h from parent object
 * Checks if parent already has this calculated value (e.g., from local data source)
 *
 * @param parent - V2Pair parent object
 * @returns Percentage change as Amount object, or null if not found
 */
export function getLiquidityPercentChange24hFromParent(parent: V2PairParent | undefined | null): {
  value: number
  currency: typeof CurrencyEnum.Usd
  __typename: typeof GraphQLTypename.Amount
} | null {
  if (!parent) {
    return null
  }

  const pair = getPairFromParent(parent)
  if (!pair || typeof pair !== 'object') {
    return null
  }

  // Check direct totalLiquidityPercentChange24h field
  if (
    'totalLiquidityPercentChange24h' in pair &&
    pair.totalLiquidityPercentChange24h !== undefined &&
    pair.totalLiquidityPercentChange24h !== null
  ) {
    const change = pair.totalLiquidityPercentChange24h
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
 * @param parent - V2Pair parent object
 * @param duration - HistoryDuration enum value
 * @returns Volume as Amount object, or null if not found
 */
export function getCumulativeVolumeFromParent(
  parent: V2PairParent | undefined | null,
  duration: HistoryDuration,
): {
  value: number
  currency: typeof CurrencyEnum.Usd
  __typename: typeof GraphQLTypename.Amount
} | null {
  if (!parent) {
    return null
  }

  const pair = getPairFromParent(parent)
  if (!pair || typeof pair !== 'object') {
    return null
  }

  // ✅ Day duration: only trust plausible 24h volume (subgraph Pair.volumeUSD is lifetime cumulative).
  if (duration === HistoryDurationEnum.Day) {
    const dayVolume = extractPlausiblePoolDayVolumeUsd(pair)
    if (dayVolume != null) {
      return {
        value: dayVolume,
        currency: CurrencyEnum.Usd,
        __typename: GraphQLTypename.Amount,
      }
    }
  }

  // ✅ 优先级3: Check direct cumulativeVolume field
  if (
    'cumulativeVolume' in pair &&
    pair.cumulativeVolume !== undefined &&
    pair.cumulativeVolume !== null
  ) {
    const volume = pair.cumulativeVolume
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

  // ✅ For Month duration, fallback to volume30d (LocalPoolDataSource) after cumulativeVolume
  if (duration === HistoryDurationEnum.Month) {
    if ('volume30d' in pair && pair.volume30d !== undefined && pair.volume30d !== null) {
      const volume = pair.volume30d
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

  return null
}

/**
 * Sum the last N daily-ish points from local historicalVolume (fallback when subgraph fails).
 * Mirrors subgraph logic that sums the most recent Math.ceil(durationDays) pairDayDatas.
 */
export function cumulativeVolumeFromLocalHistoricalVolume(
  historicalVolume: unknown,
  durationDays: number,
): {
  value: number
  currency: typeof CurrencyEnum.Usd
  __typename: typeof GraphQLTypename.Amount
} | null {
  if (!historicalVolume || !Array.isArray(historicalVolume) || historicalVolume.length === 0) {
    return null
  }
  const dayBuckets = Math.max(1, Math.ceil(durationDays))
  const points = historicalVolume
    .filter((p): p is { timestamp?: number | string; value?: number | string } => {
      return p != null && typeof p === 'object'
    })
    .map((p) => ({
      timestamp: (() => {
        const t = p.timestamp
        if (typeof t === 'number' && isFinite(t)) {
          return Math.floor(t)
        }
        if (typeof t === 'string') {
          const n = parseInt(t, 10)
          return isNaN(n) ? NaN : n
        }
        return NaN
      })(),
      value: safeParseFloat(p.value !== undefined && p.value !== null ? String(p.value) : '0') ?? 0,
    }))
    .filter((p) => !isNaN(p.timestamp) && p.timestamp > 0)
    .sort((a, b) => a.timestamp - b.timestamp)

  if (points.length === 0) {
    return null
  }

  const slice = points.slice(-Math.min(dayBuckets, points.length))
  const total = slice.reduce((acc, p) => acc + (isNaN(p.value) ? 0 : p.value), 0)
  return {
    value: isNaN(total) ? 0 : total,
    currency: CurrencyEnum.Usd,
    __typename: GraphQLTypename.Amount,
  }
}

const MIN_HISTORICAL_VOLUME_CHART_POINTS = 3

function mapV2PairHistoricalVolumeRowsToTimestampedAmounts(
  pairIdLower: string,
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
      const itemValue = item.value != null ? safeParseFloat(String(item.value)) ?? 0 : 0
      return {
        id: `${pairIdLower}_${itemTimestamp}_${itemValue}`,
        timestamp: isNaN(itemTimestamp) ? 0 : itemTimestamp,
        value: isNaN(itemValue) ? 0 : itemValue,
        currency: CurrencyEnum.Usd,
        __typename: GraphQLTypename.TimestampedAmount,
      } as ResolversParentTypes['TimestampedAmount']
    })
    .filter((item) => item.timestamp > 0 && item.value >= 0)
}

function sliceV2PairHistoricalVolumeByDays(
  rows: ResolversParentTypes['TimestampedAmount'][],
  days: number,
): ResolversParentTypes['TimestampedAmount'][] {
  return sliceHistoricalSeriesByUnixDays(rows, days, getCurrentUnixTimestamp())
}

function resolveV2PairHistoricalVolumeFromLocal(
  pairParent: V2PairParent,
  pairIdLower: string,
  validatedChain: Chain,
  days: number,
  duration: HistoryDuration,
): ResolversParentTypes['TimestampedAmount'][] | null {
  const pair = getPairFromParent(pairParent)
  if (pair && typeof pair === 'object' && 'historicalVolume' in pair) {
    const parentHistoricalVolume = (pair as { historicalVolume?: unknown }).historicalVolume
    if (
      parentHistoricalVolume &&
      Array.isArray(parentHistoricalVolume) &&
      parentHistoricalVolume.length > 0
    ) {
      const mapped = sliceV2PairHistoricalVolumeByDays(
        mapV2PairHistoricalVolumeRowsToTimestampedAmounts(pairIdLower, parentHistoricalVolume),
        days,
      )
      if (mapped.length >= MIN_HISTORICAL_VOLUME_CHART_POINTS) {
        return mapped
      }
    }
  }

  const fromFile = getLocalPoolHistoricalVolume(validatedChain, pairIdLower)
  if (fromFile && fromFile.length > 0) {
    const mapped = sliceV2PairHistoricalVolumeByDays(
      mapV2PairHistoricalVolumeRowsToTimestampedAmounts(pairIdLower, fromFile),
      days,
    )
    if (mapped.length >= MIN_HISTORICAL_VOLUME_CHART_POINTS) {
      return mapped
    }
  }

  const chainId = getChainId(validatedChain)
  const localPool = chainId != null ? getLocalPool(chainId, pairIdLower) : null
  if (
    localPool?.historicalVolume &&
    Array.isArray(localPool.historicalVolume) &&
    localPool.historicalVolume.length > 0
  ) {
    const mapped = sliceV2PairHistoricalVolumeByDays(
      mapV2PairHistoricalVolumeRowsToTimestampedAmounts(pairIdLower, localPool.historicalVolume),
      days,
    )
    if (mapped.length >= MIN_HISTORICAL_VOLUME_CHART_POINTS) {
      return mapped
    }
  }

  const volume24h = extractPoolVolume24hUsd(localPool ?? pair)
  if (volume24h != null) {
    const synthesized = synthesizePoolHistoricalVolumeFromVolume24h(volume24h, duration)
    if (synthesized.length > 0) {
      const mapped = sliceV2PairHistoricalVolumeByDays(
        mapV2PairHistoricalVolumeRowsToTimestampedAmounts(pairIdLower, synthesized),
        days,
      )
      if (mapped.length > 0) {
        return mapped
      }
    }
  }

  return null
}

export const V2PairResolvers = {
  V2Pair: {
    // Basic field mappings
    id: (parent: ResolversParentTypes['V2Pair']) => resolveV2PairId(parent as V2PairParent),

    protocolVersion: () => ProtocolVersionEnum.V2,

    chain: (parent: ResolversParentTypes['V2Pair'], _: unknown, graphQLContext: GraphQLContext) => {
      const pairParent = parent as V2PairParent
      // ✅ 优先级：GraphQLContext > parent > default
      // Schema: chain: Chain! (无参数，所以不从 args 获取)
      const chainValue =
        graphQLContext?.cacheDataSource?.chain ||
        (pairParent as { chain?: Chain })?.chain ||
        ChainEnum.Ethereum
      try {
        return AddressValidator.validateChain(
          typeof chainValue === 'string' ? chainValue : (chainValue as Chain),
          'chain',
        )
      } catch (error) {
        getLogger().warn('V2PairResolver.chain: Invalid chain, defaulting to ETHEREUM', {
          chain: chainValue,
          error,
        })
        return ChainEnum.Ethereum
      }
    },

    address: (parent: ResolversParentTypes['V2Pair']) => {
      const pairParent = parent as V2PairParent
      const address = getAddressFromV2PairParent(pairParent)
      if (address) {
        return address.startsWith('0x') ? address.toLowerCase() : address
      }
      const pairId = (pairParent as { pair?: { id?: string } }).pair?.id || pairParent.id
      if (pairId && typeof pairId === 'string') {
        return pairId.startsWith('0x') ? pairId.toLowerCase() : pairId
      }
      return undefined
    },

    createdAtTimestamp: async (parent: ResolversParentTypes['V2Pair']) => {
      const pair = getPairFromParent(parent as V2PairParent)
      if (pair && typeof pair === 'object' && 'createdAtTimestamp' in pair) {
        const timestamp = pair.createdAtTimestamp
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

    txCount: async (parent: ResolversParentTypes['V2Pair']) => {
      const pair = getPairFromParent(parent as V2PairParent)
      if (pair && typeof pair === 'object' && 'txCount' in pair) {
        const txCount = pair.txCount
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

    token0: async (parent: ResolversParentTypes['V2Pair']) => {
      const pairParent = parent as V2PairParent
      const pair = getPairFromParent(pairParent)
      if (
        pair &&
        typeof pair === 'object' &&
        'token0' in pair &&
        typeof pair.token0 === 'object' &&
        pair.token0
      ) {
        const token0 = pair.token0
        const tokenId = token0.id
        if (!tokenId || typeof tokenId !== 'string') {
          return null
        }

        const localData = pairParent._localData
        return buildNestedPoolTokenParent({
          tokenId,
          chain: (pairParent as { chain?: Chain }).chain || ChainEnum.Ethereum,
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

    token1: async (parent: ResolversParentTypes['V2Pair']) => {
      const pairParent = parent as V2PairParent
      const pair = getPairFromParent(pairParent)
      if (
        pair &&
        typeof pair === 'object' &&
        'token1' in pair &&
        typeof pair.token1 === 'object' &&
        pair.token1
      ) {
        const token1 = pair.token1
        const tokenId = token1.id
        if (!tokenId || typeof tokenId !== 'string') {
          return null
        }

        const localData = pairParent._localData
        return buildNestedPoolTokenParent({
          tokenId,
          chain: (pairParent as { chain?: Chain }).chain || ChainEnum.Ethereum,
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

    token0Supply: async (parent: ResolversParentTypes['V2Pair']) => {
      const pair = getPairFromParent(parent as V2PairParent)
      if (
        pair &&
        typeof pair === 'object' &&
        'reserve0' in pair &&
        pair.reserve0 !== undefined &&
        pair.reserve0 !== null
      ) {
        // Convert BigDecimal to Float, safely handling NaN
        const value = safeParseFloat(pair.reserve0.toString())
        return value ?? 0
      }
      return 0
    },

    token1Supply: async (parent: ResolversParentTypes['V2Pair']) => {
      const pair = getPairFromParent(parent as V2PairParent)
      if (
        pair &&
        typeof pair === 'object' &&
        'reserve1' in pair &&
        pair.reserve1 !== undefined &&
        pair.reserve1 !== null
      ) {
        // Convert BigDecimal to Float, safely handling NaN
        const value = safeParseFloat(pair.reserve1.toString())
        return value ?? 0
      }
      return 0
    },

    totalLiquidity: async (parent: ResolversParentTypes['V2Pair']) => {
      const pair = getPairFromParent(parent as V2PairParent)
      if (!pair || typeof pair !== 'object') {
        return null
      }

      // First, try to get from totalLiquidityAmount (Amount object format from data source)
      if (
        'totalLiquidityAmount' in pair &&
        pair.totalLiquidityAmount !== undefined &&
        pair.totalLiquidityAmount !== null
      ) {
        const totalLiquidityAmount = pair.totalLiquidityAmount as {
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
        'totalLiquidity' in pair &&
        pair.totalLiquidity !== undefined &&
        pair.totalLiquidity !== null
      ) {
        const value = safeParseFloat(pair.totalLiquidity.toString())
        if (value !== null && !isNaN(value)) {
          return {
            value,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
        }
      }

      // Third, fallback to reserveUSD (for backward compatibility)
      if ('reserveUSD' in pair && pair.reserveUSD !== undefined && pair.reserveUSD !== null) {
        const value = safeParseFloat(pair.reserveUSD.toString())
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
      parent: ResolversParentTypes['V2Pair'],
      _: unknown,
      graphQLContext: GraphQLContext,
    ) => {
      const pairParent = parent as V2PairParent
      const pairId = resolveV2PairId(pairParent)
      if (!pairId) {
        return { value: 0, currency: CurrencyEnum.Usd, __typename: GraphQLTypename.Amount }
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        pairParent,
        graphQLContext,
      )
      const pairIdLower = address.toLowerCase()

      try {
        // ✅ 使用统一的缓存键构建函数，确保类型一致性
        const cacheKey = CacheKeys.v2PairTotalLiquidityPercentChange24h({
          chain: validatedChain,
          address: pairIdLower,
        })
        const cached = getCached<{
          value: number
          currency: typeof CurrencyEnum.Usd
          __typename: typeof GraphQLTypename.Amount
        }>(cacheKey)
        if (cached) {
          getLogger().debug('V2Pair totalLiquidityPercentChange24h cache HIT', {
            chain: validatedChain,
            pairId: pairIdLower,
          })
          return cached
        }

        // Try to get pre-calculated value from parent first (e.g., from local data source)
        const preCalculated = getLiquidityPercentChange24hFromParent(pairParent)
        if (preCalculated !== null) {
          getLogger().debug(
            'V2Pair totalLiquidityPercentChange24h: Using pre-calculated value from parent',
            {
              chain: validatedChain,
              pairId: pairIdLower,
              value: preCalculated.value,
            },
          )
          // Cache the pre-calculated value
          setCached(cacheKey, preCalculated, ttlV2PairFieldCache(cacheKey))
          return preCalculated
        }

        const chainClient = createChainApolloClient(
          validatedChain,
          ProtocolVersionEnum.V2,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        // Try to get current TVL from parent first (avoid unnecessary query)
        const pair = getPairFromParent(pairParent)
        let currentTvl = 0
        if (
          pair &&
          typeof pair === 'object' &&
          'reserveUSD' in pair &&
          pair.reserveUSD !== undefined &&
          pair.reserveUSD !== null
        ) {
          currentTvl = safeParseFloat(pair.reserveUSD.toString()) ?? 0
        }

        // If not available from parent, fetch from subgraph
        if (currentTvl === 0) {
          const currentPairResult = await chainClient.query({
            query: GET_V2_PAIR_QUERY,
            variables: {
              pairId: pairIdLower,
            },
            fetchPolicy: 'network-only',
          })

          const currentPair = currentPairResult.data?.pair || pair
          currentTvl =
            currentPair &&
            typeof currentPair === 'object' &&
            'reserveUSD' in currentPair &&
            currentPair.reserveUSD !== undefined &&
            currentPair.reserveUSD !== null
              ? safeParseFloat(currentPair.reserveUSD.toString()) ?? 0
              : 0
        }

        const dayDataResult = await chainClient.query({
          query: GET_V2_PAIR_DAY_DATA_QUERY,
          variables: {
            pairId: pairIdLower,
            days: 2,
          },
          fetchPolicy: 'network-only',
        })

        const dayData = dayDataResult.data?.pairDayDatas || []
        if (dayData.length < 2) {
          const result = {
            value: 0,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
          setCached(cacheKey, result, ttlV2PairFieldCache(cacheKey))
          return result
        }

        const day24hAgo = dayData[1]
        const tvl24hAgo =
          day24hAgo &&
          typeof day24hAgo === 'object' &&
          'reserveUSD' in day24hAgo &&
          day24hAgo.reserveUSD !== undefined &&
          day24hAgo.reserveUSD !== null
            ? safeParseFloat(day24hAgo.reserveUSD.toString()) ?? 0
            : 0

        if (tvl24hAgo === 0) {
          const result = {
            value: 0,
            currency: CurrencyEnum.Usd,
            __typename: GraphQLTypename.Amount,
          }
          setCached(cacheKey, result, ttlV2PairFieldCache(cacheKey))
          return result
        }

        const percentChange = ((currentTvl - tvl24hAgo) / tvl24hAgo) * 100
        const result = {
          value: isNaN(percentChange) ? 0 : percentChange,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        }

        // Cache the result
        setCached(cacheKey, result, ttlV2PairFieldCache(cacheKey))

        return result
      } catch (error) {
        getLogger().error('Error calculating V2Pair totalLiquidityPercentChange24h:', {
          error: error instanceof Error ? error.message : String(error),
          chain: validatedChain,
          pairId: pairIdLower,
        })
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
      parent: ResolversParentTypes['V2Pair'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext,
    ) => {
      const pairParent = parent as V2PairParent
      const pairId = resolveV2PairId(pairParent)
      if (!pairId) {
        return { value: 0, currency: CurrencyEnum.Usd, __typename: GraphQLTypename.Amount }
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        pairParent,
        graphQLContext,
      )
      const pairIdLower = address.toLowerCase()
      const days = durationToDays(duration)
      const cacheKey = CacheKeys.v2PairCumulativeVolume({
        chain: validatedChain,
        address: pairIdLower,
        duration,
      })

      try {
        const cached = getCached<{
          value: number
          currency: typeof CurrencyEnum.Usd
          __typename: typeof GraphQLTypename.Amount
        }>(cacheKey)
        if (cached) {
          getLogger().debug('V2Pair cumulativeVolume cache HIT', {
            chain: validatedChain,
            pairId: pairIdLower,
            duration,
          })
          return cached
        }

        // Try to get pre-calculated value from parent first (e.g., from local data source)
        // Note: This works best for Day duration (volume24h), other durations may need subgraph query
        const preCalculated = getCumulativeVolumeFromParent(pairParent, duration)
        if (preCalculated !== null) {
          getLogger().debug('V2Pair cumulativeVolume: Using pre-calculated value from parent', {
            chain: validatedChain,
            pairId: pairIdLower,
            duration,
            value: preCalculated.value,
          })
          // Cache the pre-calculated value
          setCached(cacheKey, preCalculated, ttlV2PairFieldCache(cacheKey))
          return preCalculated
        }

        const chainClient = createChainApolloClient(
          validatedChain,
          ProtocolVersionEnum.V2,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        const result = await chainClient.query({
          query: GET_V2_PAIR_DAY_DATA_QUERY,
          variables: {
            pairId: pairIdLower,
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.pairDayDatas || []

        let totalVolume = 0
        for (const day of dayData) {
          if (
            day &&
            typeof day === 'object' &&
            'dailyVolumeUSD' in day &&
            day.dailyVolumeUSD !== undefined &&
            day.dailyVolumeUSD !== null
          ) {
            const volume = safeParseFloat(day.dailyVolumeUSD.toString())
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
        setCached(cacheKey, finalResult, ttlV2PairFieldCache(cacheKey))

        return finalResult
      } catch (error) {
        // validatedChain 和 pairIdLower 已经在 try 块外定义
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
          getLogger().debug('V2Pair cumulativeVolume: Validation failed, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            pairId: pairIdLower,
            duration,
          })
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug('V2Pair cumulativeVolume: Subgraph unavailable, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            pairId: pairIdLower,
            duration,
          })
        } else {
          // Non-network errors are actual problems, log as warning
          getLogger().warn('V2Pair cumulativeVolume: Error calculating, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            pairId: pairIdLower,
            duration,
          })
        }

        // Same pattern as historicalVolume: subgraph failure → try localPools / unified pool entry
        try {
          const { getLocalPool } = await import('../services/localDataService.js')
          const chainId = getChainId(validatedChain)
          if (chainId != null) {
            const localPool = getLocalPool(chainId, pairIdLower)
            if (localPool) {
              const fromFields = getCumulativeVolumeFromParent(
                localPool as unknown as V2PairParent,
                duration,
              )
              if (fromFields !== null) {
                getLogger().debug(
                  'V2Pair cumulativeVolume: Using local pool fields after subgraph error',
                  {
                    chain: validatedChain,
                    pairId: pairIdLower,
                    duration,
                    value: fromFields.value,
                  },
                )
                setCached(cacheKey, fromFields, ttlV2PairFieldCache(cacheKey))
                return fromFields
              }
              const fromHistory = cumulativeVolumeFromLocalHistoricalVolume(
                localPool.historicalVolume,
                days,
              )
              if (fromHistory !== null) {
                getLogger().debug(
                  'V2Pair cumulativeVolume: Using local historicalVolume after subgraph error',
                  {
                    chain: validatedChain,
                    pairId: pairIdLower,
                    duration,
                    value: fromHistory.value,
                  },
                )
                setCached(cacheKey, fromHistory, ttlV2PairFieldCache(cacheKey))
                return fromHistory
              }
            }
          }
        } catch {
          // ignore local fallback errors
        }

        return { value: 0, currency: CurrencyEnum.Usd, __typename: GraphQLTypename.Amount }
      }
    },

    /**
     * Get historical volume as time series
     * 数据源优先级：1) 缓存 2) 本地闭环（parent / JSON / volume24h 合成） 3) Subgraph 4) 本地回退
     */
    historicalVolume: async (
      parent: ResolversParentTypes['V2Pair'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext,
    ) => {
      const pairParent = parent as V2PairParent
      const pairId = resolveV2PairId(pairParent)
      if (!pairId) {
        return []
      }

      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        pairParent,
        graphQLContext,
      )
      const pairIdLower = address.toLowerCase()
      const days = durationToDays(duration)

      const cacheKey = CacheKeys.v2PairHistoricalVolume({
        chain: validatedChain,
        address: pairIdLower,
        duration,
      })
      const cached = getCached<Array<ResolversParentTypes['TimestampedAmount']>>(cacheKey)
      if (cached && Array.isArray(cached) && cached.length > 0) {
        getLogger().debug('V2Pair historicalVolume cache HIT', {
          chain: validatedChain,
          pairId: pairIdLower,
          duration,
        })
        return cached
      }

      const localVolume = resolveV2PairHistoricalVolumeFromLocal(
        pairParent,
        pairIdLower,
        validatedChain,
        days,
        duration,
      )
      if (localVolume && localVolume.length > 0) {
        getLogger().debug('V2Pair historicalVolume: Using local data', {
          chain: validatedChain,
          pairId: pairIdLower,
          duration,
          count: localVolume.length,
        })
        setCached(cacheKey, localVolume, ttlV2PairFieldCache(cacheKey))
        return localVolume
      }

      try {
        const chainClient = createChainApolloClient(
          validatedChain,
          ProtocolVersionEnum.V2,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        const result = await chainClient.query({
          query: GET_V2_PAIR_DAY_DATA_QUERY,
          variables: {
            pairId: pairId.toLowerCase(),
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.pairDayDatas || []
        const mapped = dayData
          .reverse()
          .map(
            (
              day: { date?: number | string; dailyVolumeUSD?: number | string } | undefined | null,
            ) => {
              const timestamp =
                day && typeof day === 'object' && 'date' in day && day.date !== undefined
                  ? typeof day.date === 'number'
                    ? Math.floor(day.date)
                    : parseInt(day.date.toString(), 10)
                  : 0
              const value =
                day &&
                typeof day === 'object' &&
                'dailyVolumeUSD' in day &&
                day.dailyVolumeUSD !== undefined &&
                day.dailyVolumeUSD !== null
                  ? safeParseFloat(day.dailyVolumeUSD.toString()) ?? 0
                  : 0
              return {
                id: `${pairIdLower}_${timestamp}_${value}`,
                timestamp: isNaN(timestamp) ? 0 : timestamp,
                value: isNaN(value) ? 0 : value,
                currency: CurrencyEnum.Usd,
                __typename: GraphQLTypename.TimestampedAmount,
              }
            },
          )

        if (mapped.length >= MIN_HISTORICAL_VOLUME_CHART_POINTS) {
          setCached(cacheKey, mapped, ttlV2PairFieldCache(cacheKey))
          return mapped
        }

        const synthesizedVolume = resolveV2PairHistoricalVolumeFromLocal(
          pairParent,
          pairIdLower,
          validatedChain,
          days,
          duration,
        )
        if (synthesizedVolume && synthesizedVolume.length > 0) {
          setCached(cacheKey, synthesizedVolume, ttlV2PairFieldCache(cacheKey))
          return synthesizedVolume
        }

        if (mapped.length > 0) {
          setCached(cacheKey, mapped, ttlV2PairFieldCache(cacheKey))
        }
        return mapped
      } catch (error) {
        const synthesizedVolume = resolveV2PairHistoricalVolumeFromLocal(
          pairParent,
          pairIdLower,
          validatedChain,
          days,
          duration,
        )
        if (synthesizedVolume && synthesizedVolume.length > 0) {
          getLogger().debug('V2Pair historicalVolume: Using local synthesis after subgraph error', {
            chain: validatedChain,
            pairId: pairIdLower,
            duration,
            count: synthesizedVolume.length,
          })
          setCached(cacheKey, synthesizedVolume, ttlV2PairFieldCache(cacheKey))
          return synthesizedVolume
        }

        getLogger().debug('V2Pair historicalVolume: Subgraph failed, no local fallback', {
          error: error instanceof Error ? error.message : String(error),
          chain: validatedChain,
          pairId: pairIdLower,
        })
        return []
      }
    },

    /**
     * Get price history as time series
     */
    priceHistory: async (
      parent: ResolversParentTypes['V2Pair'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext,
    ) => {
      const pairParent = parent as V2PairParent
      const pairId = resolveV2PairId(pairParent)
      if (!pairId) {
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        pairParent,
        graphQLContext,
      )
      const pairIdLower = address.toLowerCase()
      const days = durationToDays(duration)
      const priceHistoryCacheKey = CacheKeys.v2PairPriceHistory({
        chain: validatedChain,
        address: pairIdLower,
        duration,
      })

      try {
        const cachedPrices =
          getCached<Array<ResolversParentTypes['TimestampedPoolPrice']>>(priceHistoryCacheKey)
        if (cachedPrices && cachedPrices.length > 0) {
          getLogger().debug('V2Pair priceHistory cache HIT', {
            chain: validatedChain,
            pairId: pairIdLower,
            duration,
          })
          return cachedPrices
        }

        const chainClient = createChainApolloClient(
          validatedChain,
          ProtocolVersionEnum.V2,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        const result = await chainClient.query({
          query: GET_V2_PAIR_DAY_DATA_QUERY,
          variables: {
            pairId: pairId.toLowerCase(),
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.pairDayDatas || []
        const mappedPrices = dayData.reverse().map(
          (
            day:
              | {
                  date?: number | string
                  token0Price?: number | string
                  token1Price?: number | string
                  reserve0?: number | string
                  reserve1?: number | string
                }
              | undefined
              | null,
          ) => {
            const timestamp =
              day && typeof day === 'object' && 'date' in day && day.date !== undefined
                ? typeof day.date === 'number'
                  ? Math.floor(day.date)
                  : parseInt(day.date.toString(), 10)
                : 0
            const { token0Price: finalToken0Price, token1Price: finalToken1Price } =
              resolveV2PairDayHumanPricesFromSubgraphRow(day ?? {}, {
                minSubgraphPrice: BACKEND_MIN_USABLE_SUBGRAPH_POOL_PRICE,
              })
            return {
              id: `poolPrice:${pairId.toLowerCase()}:${isNaN(timestamp) ? 0 : timestamp}`,
              timestamp: isNaN(timestamp) ? 0 : timestamp,
              token0Price: finalToken0Price,
              token1Price: finalToken1Price,
              poolId: pairId.toLowerCase(),
              __typename: GraphQLTypename.TimestampedPoolPrice,
            }
          },
        )
        if (mappedPrices.length > 0) {
          setCached(priceHistoryCacheKey, mappedPrices, ttlV2PairFieldCache(priceHistoryCacheKey))
        }
        return mappedPrices
      } catch (error) {
        getLogger().error('Error fetching V2Pair priceHistory:', {
          error: error instanceof Error ? error.message : String(error),
          chain: validatedChain,
          pairId: pairIdLower,
        })
        return []
      }
    },

    /**
     * Get pair transactions (merge Swap, Mint, Burn)
     * Supports orderBy, asc, after for sortable pagination (WEB-3706)
     */
    transactions: async (
      parent: ResolversParentTypes['V2Pair'],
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
      const pairParent = parent as V2PairParent
      const pairId = resolveV2PairId(pairParent)
      if (!pairId) {
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 address
      const { chain: validatedChain, address } = getChainAndAddressFromContext(
        pairParent,
        graphQLContext,
      )
      const pairIdLower = address.toLowerCase()
      const timestampFilter = timestampCursor ?? 9999999999
      const txCacheKey = CacheKeys.v2PairTransactions({
        chain: validatedChain,
        address: pairIdLower,
        first,
        timestampCursor:
          timestampCursor !== undefined && timestampCursor !== null ? timestampCursor : undefined,
        orderBy: orderBy != null ? (orderBy as PoolTransactionSortableField) : undefined,
        asc: asc === true ? true : undefined,
        after: after ?? undefined,
      })

      try {
        const cachedTx = getCached<Array<ResolversParentTypes['PoolTransaction']>>(txCacheKey)
        if (cachedTx) {
          getLogger().debug('V2Pair transactions cache HIT', {
            chain: validatedChain,
            pairId: pairIdLower,
            first,
          })
          return cachedTx
        }

        const chainClient = createChainApolloClient(
          validatedChain,
          ProtocolVersionEnum.V2,
          getChainApolloClientOptionsFromContext(graphQLContext),
        )

        // Fetch all transaction types in parallel using Promise.allSettled for graceful error handling
        // This allows partial success: if one query fails, others can still succeed
        const [swapsResult, mintsResult, burnsResult] = await Promise.allSettled([
          chainClient.query({
            query: GET_V2_PAIR_SWAPS_QUERY,
            variables: {
              pairId: pairId.toLowerCase(),
              first: first > 0 ? first * 3 : 0,
              timestampCursor: Math.floor(timestampFilter),
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
          chainClient.query({
            query: GET_V2_PAIR_MINTS_QUERY,
            variables: {
              pairId: pairId.toLowerCase(),
              first: first > 0 ? first * 3 : 0,
              timestampCursor: Math.floor(timestampFilter),
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
          chainClient.query({
            query: GET_V2_PAIR_BURNS_QUERY,
            variables: {
              pairId: pairId.toLowerCase(),
              first: first > 0 ? first * 3 : 0,
              timestampCursor: Math.floor(timestampFilter),
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
        ])

        const pair = getPairFromParent(pairParent)
        const pairData = pair || pairParent

        // Process results with graceful error handling
        // Extract successful results and log errors for failed queries
        let swaps: Array<ReturnType<typeof transformV2Swap>> = []
        let mints: Array<ReturnType<typeof transformV2Mint>> = []
        let burns: Array<ReturnType<typeof transformV2Burn>> = []

        // Process swaps result
        if (swapsResult.status === 'fulfilled') {
          if (swapsResult.value.errors && swapsResult.value.errors.length > 0) {
            getLogger().debug('V2Pair transactions: GraphQL errors fetching swaps', {
              chain: validatedChain,
              pairId,
              errors: swapsResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          swaps = (swapsResult.value.data?.swaps || []).map((swap: Record<string, unknown>) => {
            const swapData = { ...swap, pair: pairData } as unknown as SubgraphV2Swap
            return transformV2Swap(swapData, validatedChain, pairData as SubgraphPairOrPool)
          })
        } else {
          const errorMessage =
            swapsResult.reason instanceof Error
              ? swapsResult.reason.message
              : String(swapsResult.reason)
          getLogger().debug('V2Pair transactions: Failed to fetch swaps', {
            chain: validatedChain,
            pairId,
            error: errorMessage,
          })
        }

        // Process mints result
        if (mintsResult.status === 'fulfilled') {
          if (mintsResult.value.errors && mintsResult.value.errors.length > 0) {
            getLogger().debug('V2Pair transactions: GraphQL errors fetching mints', {
              chain: validatedChain,
              pairId,
              errors: mintsResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          mints = (mintsResult.value.data?.mints || []).map((mint: Record<string, unknown>) => {
            const mintData = { ...mint, pair: pairData } as unknown as SubgraphV2Mint
            return transformV2Mint(mintData, validatedChain, pairData as SubgraphPairOrPool)
          })
        } else {
          const errorMessage =
            mintsResult.reason instanceof Error
              ? mintsResult.reason.message
              : String(mintsResult.reason)
          getLogger().debug('V2Pair transactions: Failed to fetch mints', {
            chain: validatedChain,
            pairId,
            error: errorMessage,
          })
        }

        // Process burns result
        if (burnsResult.status === 'fulfilled') {
          if (burnsResult.value.errors && burnsResult.value.errors.length > 0) {
            getLogger().debug('V2Pair transactions: GraphQL errors fetching burns', {
              chain: validatedChain,
              pairId,
              errors: burnsResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          burns = (burnsResult.value.data?.burns || []).map((burn: Record<string, unknown>) => {
            const burnData = { ...burn, pair: pairData } as unknown as SubgraphV2Burn
            return transformV2Burn(burnData, validatedChain, pairData as SubgraphPairOrPool)
          })
        } else {
          const errorMessage =
            burnsResult.reason instanceof Error
              ? burnsResult.reason.message
              : String(burnsResult.reason)
          getLogger().debug('V2Pair transactions: Failed to fetch burns', {
            chain: validatedChain,
            pairId,
            error: errorMessage,
          })
        }

        const allTransactions = [...swaps, ...mints, ...burns]

        const uniqueTransactions = Array.from(
          new Map(allTransactions.map((tx) => [tx.id, tx])).values(),
        )

        const orderByVal = (orderBy as string) ?? PoolTransactionSortableFieldEnum.Timestamp
        const ascVal = asc ?? false

        if (after || orderByVal !== PoolTransactionSortableFieldEnum.Timestamp || ascVal) {
          const sliced = filterSortAndTake(
            uniqueTransactions,
            orderByVal,
            ascVal,
            after ?? null,
            first > 0 ? first : 0,
          )
          setCached(txCacheKey, sliced, ttlV2PairFieldCache(txCacheKey))
          return sliced
        }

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

        setCached(txCacheKey, sorted, ttlV2PairFieldCache(txCacheKey))
        return sorted
      } catch (error) {
        getLogger().error('Error fetching V2Pair transactions:', {
          error: error instanceof Error ? error.message : String(error),
          chain: validatedChain,
          pairId: pairIdLower,
        })
        return []
      }
    },
  },
}
