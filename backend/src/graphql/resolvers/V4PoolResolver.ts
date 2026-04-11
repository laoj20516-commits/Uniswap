/**
 * V4Pool Resolver
 *
 * Resolves V4Pool queries by fetching data from V4 subgraph and transforming it
 * to match the frontend's expected schema format.
 *
 * V4Pool implements IPool interface and provides:
 * - Basic pool information (id, poolId, chain, protocolVersion, feeTier, hook)
 * - Token information (token0, token1, token0Supply, token1Supply)
 * - Liquidity metrics (totalLiquidity, totalLiquidityPercentChange24h)
 * - Volume data (cumulativeVolume, historicalVolume)
 * - Price history (priceHistory)
 * - Transaction history (transactions)
 * - Tick data (ticks) for liquidity visualization
 * - Rewards campaign (rewardsCampaign)
 *
 * V4 pools 使用 poolId (64-char hash) 而不是 address (42-char)。
 * poolId 格式：0x + 62 hex (64 chars total)。获取优先级已实现：pool.poolId → parent.poolId → pool.id / parent.id（见 getPoolIdFromParent）。
 */

import { createChainApolloClient, getChainId } from '../client.js'
import { getChainApolloClientOptionsFromContext } from '../chainApolloClientOptionsFromContext.js'
import { getLogger } from '../../utils/logger.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { AddressValidator, UNKNOWN_TOKEN_SYMBOL } from '../utils/validation.js'
import { CACHE_TTL } from '../utils/CacheTTL.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { safeParseFloat, safeParseFloatWithDefault } from '../utils/cleanup.js'
import { resolvePoolHourDayHumanPricesFromSubgraphRow, v4TickEntityPricesFromTickIdx } from '@laotl5342/subgraph-math'
import { BACKEND_MIN_USABLE_SUBGRAPH_POOL_PRICE } from '../constants/minUsableSubgraphPoolPrice.js'
import {
  GET_V4_POOL_QUERY,
  GET_V4_POOL_DAY_DATA_QUERY,
  GET_V4_POOL_HOUR_DATA_QUERY,
  GET_V4_POOL_SWAPS_QUERY,
  GET_V4_POOL_MODIFY_LIQUIDITYS_QUERY,
  GET_V4_POOL_TICKS_QUERY,
} from '../queries/poolQueries.js'
import { transformV3V4Swap, transformV4ModifyLiquidity, type SubgraphV3V4Swap, type SubgraphV4ModifyLiquidity } from '../services/transactionsService.js'
import { fetchV4PoolRewardsCampaign, type RewardsCampaignData } from '../services/rewardsService.js'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { HistoryDuration } from '../../types/graphql.js'
import { HistoryDuration as HistoryDurationEnum, Currency as CurrencyEnum, ProtocolVersion as ProtocolVersionEnum, GraphQLTypename } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import type { GraphQLContext } from '../server.js'
import { PoolTransactionSortableField as PoolTransactionSortableFieldEnum } from '../../types/graphql.js'
import { filterSortAndTake } from '../utils/poolTransactionCursor.js'
import type { QueryV4PoolArgs } from '../../types/graphql.queries.js'

/**
 * Type definitions for V4Pool resolver
 * Compatible with:
 * - GraphQL schema: V4Pool
 * - Local JSON data (from localPools.json via LocalPoolData)
 * - ConnectRPC protobuf format (via PoolStatsV4)
 */
export interface V4PoolParent {
  pool?: {
    id?: string
    /** Pool ID (V4 specific, 64-char hash) */
    poolId?: string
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
    hook?: {
      id?: string
      address?: string
      [key: string]: unknown
    } | null
    _localData?: {
      token0?: LocalTokenDataSource
      token1?: LocalTokenDataSource
      hook?: {
        id?: string
        address?: string
        [key: string]: unknown
      } | null
      rewardsCampaign?: {
        id?: string
        boostedApr?: number | string
        startTimestamp?: number | string
        endTimestamp?: number | string
        totalRewardAllocation?: string | number
        distributedRewards?: string | number
        [key: string]: unknown
      } | null
      [key: string]: unknown
    }
    [key: string]: unknown
  }
  id?: string
  /** Pool ID (V4 specific, 64-char hash) */
  poolId?: string
  chain?: Chain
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
  hook?: {
    id?: string
    address?: string
    [key: string]: unknown
  } | null
  _localData?: {
    token0?: LocalTokenDataSource
    token1?: LocalTokenDataSource
    hook?: {
      id?: string
      address?: string
      [key: string]: unknown
    } | null
    rewardsCampaign?: {
      id?: string
      boostedApr?: number | string
      startTimestamp?: number | string
      endTimestamp?: number | string
      totalRewardAllocation?: string | number
      distributedRewards?: string | number
      [key: string]: unknown
    } | null
    [key: string]: unknown
  }
  [key: string]: unknown
}

/**
 * Get pool ID from parent object
 * Extracts ID from parent object, supporting both direct ID and nested pool.id
 *
 * ⚠️ V4 Pool 特殊处理：
 * - V4 pools 使用 poolId (64-char hash) 而不是 address (42-char)
 * - poolId 格式：0x + 62 hex characters (64 chars total)
 * - 优先从 pool.poolId 获取，然后从 pool.id 或 parent.id 获取
 *
 * @param parent - V4Pool parent object
 * @returns Pool ID string or undefined
 */
export function getPoolIdFromParent(parent: V4PoolParent | undefined | null): string | undefined {
  if (!parent) return undefined

  // Priority 1: Check pool.poolId (V4 specific field)
  if (parent.pool && typeof parent.pool === 'object' && 'poolId' in parent.pool && parent.pool.poolId) {
    const poolId = parent.pool.poolId
    if (typeof poolId === 'string' && poolId.trim().length > 0) {
      return poolId.trim().toLowerCase()
    }
  }

  // Priority 2: Check parent.poolId (direct field)
  if (parent && typeof parent === 'object' && 'poolId' in parent && parent.poolId) {
    const poolId = parent.poolId
    if (typeof poolId === 'string' && poolId.trim().length > 0) {
      return poolId.trim().toLowerCase()
    }
  }

  // Priority 3: Check pool.id or parent.id (fallback)
  const poolId = parent.pool?.id || parent.id
  return poolId && typeof poolId === 'string' && poolId.trim().length > 0 ? poolId.trim().toLowerCase() : undefined
}

/**
 * Extract pool object from parent
 * Handles both direct pool data and nested pool wrapper
 *
 * @param parent - V4Pool parent object
 * @returns Pool object or parent itself
 */
export function getPoolFromParent(parent: V4PoolParent | undefined | null): V4PoolParent | null {
  if (!parent) return null
  return parent.pool || parent
}

/**
 * Get totalValueLockedUSD from parent object
 * Checks multiple possible locations in the parent structure
 *
 * @param parent - V4Pool parent object
 * @returns TVL value as number, or null if not found
 */
export function getTvlFromParent(parent: V4PoolParent | undefined | null): number | null {
  if (!parent) return null

  const pool = getPoolFromParent(parent)
  if (!pool || typeof pool !== 'object') return null

  // Check direct totalValueLockedUSD field
  if ('totalValueLockedUSD' in pool && pool.totalValueLockedUSD !== undefined && pool.totalValueLockedUSD !== null) {
    const tvl = safeParseFloat(pool.totalValueLockedUSD.toString())
    if (tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl > 0) {
      return tvl
    }
  }

  // Check totalLiquidity field (Amount object format)
  if ('totalLiquidity' in pool && pool.totalLiquidity !== undefined && pool.totalLiquidity !== null) {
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

  return null
}

/**
 * Get totalLiquidityPercentChange24h from parent object
 * Checks if parent already has this calculated value (e.g., from local data source)
 *
 * @param parent - V4Pool parent object
 * @returns Percentage change as Amount object, or null if not found
 */
export function getLiquidityPercentChange24hFromParent(parent: V4PoolParent | undefined | null): { value: number; currency: typeof CurrencyEnum.Usd; __typename: typeof GraphQLTypename.Amount } | null {
  if (!parent) return null

  const pool = getPoolFromParent(parent)
  if (!pool || typeof pool !== 'object') return null

  // Check direct totalLiquidityPercentChange24h field
  if ('totalLiquidityPercentChange24h' in pool && pool.totalLiquidityPercentChange24h !== undefined && pool.totalLiquidityPercentChange24h !== null) {
    const change = pool.totalLiquidityPercentChange24h
    if (typeof change === 'object' && change !== null && 'value' in change) {
      const value = safeParseFloat((change as { value?: number | string }).value?.toString())
      if (value !== null && !isNaN(value) && isFinite(value)) {
        return createAmount(value)
      }
    } else if (typeof change === 'number' || typeof change === 'string') {
      const value = safeParseFloat(change.toString())
      if (value !== null && !isNaN(value) && isFinite(value)) {
        return createAmount(value)
      }
    }
  }

  // Check _localData for pre-calculated value
  const localData = (pool as V4PoolParent)?._localData || (parent as V4PoolParent)?._localData
  if (localData && typeof localData === 'object' && 'totalLiquidityPercentChange24h' in localData) {
    const change = (localData as { totalLiquidityPercentChange24h?: { value?: number | string } | number | string }).totalLiquidityPercentChange24h
    if (change !== undefined && change !== null) {
      if (typeof change === 'object' && 'value' in change) {
        const value = safeParseFloat((change as { value?: number | string }).value?.toString())
        if (value !== null && !isNaN(value) && isFinite(value)) {
          return createAmount(value)
        }
      } else if (typeof change === 'number' || typeof change === 'string') {
        const value = safeParseFloat(change.toString())
        if (value !== null && !isNaN(value) && isFinite(value)) {
          return createAmount(value)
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
 * @param parent - V4Pool parent object
 * @param duration - HistoryDuration enum value
 * @returns Volume as Amount object, or null if not found
 */
export function getCumulativeVolumeFromParent(
  parent: V4PoolParent | undefined | null,
  duration: HistoryDuration
): { value: number; currency: typeof CurrencyEnum.Usd; __typename: typeof GraphQLTypename.Amount } | null {
  if (!parent) return null

  const pool = getPoolFromParent(parent)
  if (!pool || typeof pool !== 'object') return null

  // ✅ 优先级1: For Day duration, check volume24h field (from LocalPoolDataSource)
  if (duration === HistoryDurationEnum.Day) {
    if ('volume24h' in pool && pool.volume24h !== undefined && pool.volume24h !== null) {
      const volume = pool.volume24h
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

    // ✅ 优先级2: Check volumeUSD field (from LocalPoolDataSource) as fallback for Day duration
    if ('volumeUSD' in pool && pool.volumeUSD !== undefined && pool.volumeUSD !== null) {
      const volume = pool.volumeUSD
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
 * Get chain and poolId from GraphQLContext and parent with validation
 *
 * 优先级：
 * 1. GraphQLContext.chain (最高优先级)
 * 2. parent.chain (从父对象获取)
 * 3. ChainEnum.Ethereum (默认值)
 *
 * poolId 优先级：
 * 1. parent.poolId (从父对象获取)
 * 2. parent.pool?.poolId (从嵌套的 pool 对象获取)
 * 3. parent.pool?.id (从嵌套的 pool 对象获取 id 作为 poolId)
 * 4. parent.id (从父对象获取 id 作为 poolId)
 */
export function getChainAndPoolIdFromContext(
  parent: V4PoolParent,
  graphQLContext: GraphQLContext
): { chain: Chain; poolId: string } {
  const poolParent = parent

  // ✅ 优先级：GraphQLContext > parent > default
  const chainValue = graphQLContext?.cacheDataSource?.chain || poolParent?.chain || ChainEnum.Ethereum
  let validatedChain: Chain
  try {
    validatedChain = AddressValidator.validateChain(
      typeof chainValue === 'string' ? chainValue : (chainValue as Chain),
      'chain'
    )
  } catch (error) {
    getLogger().warn('V4PoolResolver: Invalid chain, defaulting to ETHEREUM', {
      chain: chainValue,
      error,
    })
    validatedChain = ChainEnum.Ethereum
  }

  // ✅ 获取 poolId（V4 使用 poolId 而不是 address）
  let poolId = poolParent?.poolId || poolParent?.pool?.poolId || poolParent?.pool?.id || poolParent?.id
  if (!poolId || typeof poolId !== 'string') {
    // 如果无法获取 poolId，返回空字符串（调用者需要处理）
    poolId = ''
  }

  return { chain: validatedChain, poolId }
}

/**
 * Build cache key for V4Pool using CacheKeys.v4Pool and QueryV4PoolArgs
 *
 * @param chain - Chain enum value
 * @param poolId - Pool ID (V4 specific, 64-char hash)
 * @param suffix - Optional suffix for sub-field cache keys (e.g., 'liquidityChange24h', 'cumulativeVolume:Day')
 * @returns Cache key string
 */
export function buildV4PoolCacheKey(chain: Chain, poolId: string, suffix?: string): string {
  // ✅ 使用 CacheKeys.v4Pool 构建基础缓存键，使用 QueryV4PoolArgs 类型确保类型一致性
  const baseKey = CacheKeys.v4Pool({ chain, poolId } as QueryV4PoolArgs)
  return suffix ? `${baseKey}:${suffix}` : baseKey
}

/**
 * Create Amount object with USD currency
 */
export function createAmount(value: number): { value: number; currency: typeof CurrencyEnum.Usd; __typename: typeof GraphQLTypename.Amount } {
  return {
    value: isNaN(value) ? 0 : value,
    currency: CurrencyEnum.Usd,
    __typename: GraphQLTypename.Amount,
  }
}

/**
 * Parse decimals from various types
 */
export function parseDecimals(decimals: number | string | null | undefined): number | undefined {
  if (decimals === null || decimals === undefined) {
    return undefined
  }
  if (typeof decimals === 'number') {
    return decimals
  }
  const parsed = parseInt(decimals.toString(), 10)
  return isNaN(parsed) ? undefined : parsed
}

function getPoolTokenDecimalsForV4Pricing(poolParent: V4PoolParent): { d0: number; d1: number } {
  const pool = getPoolFromParent(poolParent)
  return {
    d0: parseDecimals(pool?.token0?.decimals) ?? 18,
    d1: parseDecimals(pool?.token1?.decimals) ?? 18,
  }
}

/** `priceHistory`：逻辑在 `@laotl5342/subgraph-math` {@link resolvePoolHourDayHumanPricesFromSubgraphRow}。 */
function timestampedPoolPricesFromV4SubgraphRow(
  row: { token0Price?: unknown; token1Price?: unknown; sqrtPrice?: unknown; tick?: unknown },
  poolParent: V4PoolParent,
): { token0Price: number; token1Price: number } {
  const { d0, d1 } = getPoolTokenDecimalsForV4Pricing(poolParent)
  return resolvePoolHourDayHumanPricesFromSubgraphRow(row, d0, d1, {
    minSubgraphPrice: BACKEND_MIN_USABLE_SUBGRAPH_POOL_PRICE,
  })
}

export const V4PoolResolvers = {
  V4Pool: {
    // Basic field mappings
    id: (parent: ResolversParentTypes['V4Pool']) => getPoolIdFromParent(parent as V4PoolParent),

    protocolVersion: () => ProtocolVersionEnum.V4,

    chain: (parent: ResolversParentTypes['V4Pool'], _: unknown, graphQLContext: GraphQLContext) => {
      const poolParent = parent as V4PoolParent
      // ✅ 优先级：GraphQLContext > parent > default
      // Schema: chain: Chain! (无参数，所以不从 args 获取)
      const chainValue = graphQLContext?.cacheDataSource?.chain || poolParent?.chain || ChainEnum.Ethereum
      try {
        return AddressValidator.validateChain(typeof chainValue === 'string' ? chainValue : (chainValue as Chain), 'chain')
      } catch (error) {
        getLogger().warn('V4PoolResolver.chain: Invalid chain, defaulting to ETHEREUM', {
          chain: chainValue,
          error,
        })
        return ChainEnum.Ethereum
      }
    },

    /**
     * Get poolId (V4 pools use 64-char hash instead of 42-char address)
     *
     * ⚠️ V4 Pool 特殊处理：
     * - poolId 格式：0x + 62 hex characters (64 chars total)
     * - 必须始终以 0x 开头
     * - 返回小写格式
     */
    poolId: (parent: ResolversParentTypes['V4Pool']) => {
      const poolId = getPoolIdFromParent(parent)
      if (!poolId || typeof poolId !== 'string') {
        return undefined
      }

      // V4 poolId should always start with 0x and be 64 chars (0x + 62 hex)
      const normalized = poolId.trim().toLowerCase()
      if (normalized.startsWith('0x') && normalized.length === 64) {
        return normalized
      }

      // If it doesn't start with 0x, try to add it (shouldn't happen for valid V4 pools)
      if (!normalized.startsWith('0x') && normalized.length === 62) {
        return `0x${normalized}`
      }

      // Return as-is if already normalized (should be 64 chars with 0x prefix)
      return normalized.startsWith('0x') ? normalized : undefined
    },

    createdAtTimestamp: async (parent: ResolversParentTypes['V4Pool']) => {
      const pool = getPoolFromParent(parent)
      if (pool && typeof pool === 'object' && 'createdAtTimestamp' in pool && pool.createdAtTimestamp !== undefined && pool.createdAtTimestamp !== null) {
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


    feeTier: async (parent: ResolversParentTypes['V4Pool']) => {
      const pool = getPoolFromParent(parent)
      if (pool && typeof pool === 'object' && 'feeTier' in pool && pool.feeTier !== undefined && pool.feeTier !== null) {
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

    txCount: async (parent: ResolversParentTypes['V4Pool']) => {
      const pool = getPoolFromParent(parent as V4PoolParent)
      if (pool && typeof pool === 'object' && 'txCount' in pool && pool.txCount !== undefined && pool.txCount !== null) {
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

    /**
     * Get hook (V4 pools require hook field, can be null)
     *
     * ⚠️ V4 Pool 特殊处理：
     * - hook 字段是必需的（即使可以是 null）
     * - hook.address 必须是有效的以太坊地址（42 chars）
     * - 如果 hook 是 null 或 address 是零地址，返回 null
     */
    hook: async (parent: ResolversParentTypes['V4Pool']) => {
      const pool = getPoolFromParent(parent)
      const hookSources = [
        pool && typeof pool === 'object' && 'hook' in pool ? pool.hook : null,
        parent && typeof parent === 'object' && 'hook' in parent ? parent.hook : null,
      ]

      for (const hook of hookSources) {
        // Check if hook is explicitly null (this is valid for V4 pools)
        if (hook === null) {
          return null
        }

        // Check if hook is a valid object with address
        if (
          hook &&
          typeof hook === 'object' &&
          'address' in hook &&
          hook.address &&
          typeof hook.address === 'string' &&
          hook.address.trim().toLowerCase() !== AddressValidator.getBackendNativeAddress(ChainEnum.Ethereum).toLowerCase()
        ) {
          const address = hook.address.trim().toLowerCase()
          // Validate that it's a valid Ethereum address (42 chars: 0x + 40 hex)
          if (/^0x[a-f0-9]{40}$/.test(address)) {
            return {
              id: (hook.id && typeof hook.id === 'string' ? hook.id.trim() : address).toLowerCase(),
              address,
              __typename: GraphQLTypename.V4PoolHook,
            }
          }
        }
      }

      // Return null if no valid hook found (this is valid for V4 pools)
      return null
    },

    token0: async (parent: ResolversParentTypes['V4Pool']) => {
      const poolParent = parent as ResolversParentTypes['V4Pool']
      const pool = getPoolFromParent(poolParent)
      if (pool && typeof pool === 'object' && 'token0' in pool && pool.token0 !== undefined && pool.token0 !== null) {
        const token0 = pool.token0
        // ✅ 确保 token0 是对象且不为 null
        if (!token0 || typeof token0 !== 'object') {
          return null
        }
        const tokenId = token0.id
        if (!tokenId || typeof tokenId !== 'string') {
          return null
        }

        // ✅ 安全地访问 symbol 和 name，防止 null 错误
        const symbol = (token0.symbol && typeof token0.symbol === 'string' && token0.symbol.trim() !== '')
          ? token0.symbol.trim()
          : UNKNOWN_TOKEN_SYMBOL
        const name = (token0.name && typeof token0.name === 'string' && token0.name.trim() !== '')
          ? token0.name.trim()
          : 'Unknown Token'

        const token0Data: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource } = {
          id: tokenId.toLowerCase(),
          chain: (poolParent as { chain?: Chain }).chain || ChainEnum.Ethereum,
          address: tokenId.toLowerCase(),
          symbol,
          name,
          decimals: parseDecimals(token0.decimals),
        }

        // Attach _localData if available from pool's local data source
        // This allows Token resolver to access project and market data from localTokens.json
        const localData = (pool as V4PoolParent)?._localData || (poolParent as V4PoolParent)?._localData
        if (localData && typeof localData === 'object' && 'token0' in localData && localData.token0) {
          token0Data._localData = localData.token0
        }

        return token0Data
      }
      return null
    },

    token1: async (parent: ResolversParentTypes['V4Pool']) => {
      const poolParent = parent as ResolversParentTypes['V4Pool']
      const pool = getPoolFromParent(poolParent as V4PoolParent)
      if (pool && typeof pool === 'object' && 'token1' in pool && pool.token1 !== undefined && pool.token1 !== null) {
        const token1 = pool.token1
        // ✅ 确保 token1 是对象且不为 null
        if (!token1 || typeof token1 !== 'object') {
          return null
        }
        const tokenId = token1.id
        if (!tokenId || typeof tokenId !== 'string') {
          return null
        }

        // ✅ 安全地访问 symbol 和 name，防止 null 错误
        const symbol = (token1.symbol && typeof token1.symbol === 'string' && token1.symbol.trim() !== '')
          ? token1.symbol.trim()
          : UNKNOWN_TOKEN_SYMBOL
        const name = (token1.name && typeof token1.name === 'string' && token1.name.trim() !== '')
          ? token1.name.trim()
          : 'Unknown Token'

        const token1Data: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource } = {
          id: tokenId.toLowerCase(),
          chain: (poolParent as { chain?: Chain }).chain || ChainEnum.Ethereum,
          address: tokenId.toLowerCase(),
          symbol,
          name,
          decimals: parseDecimals(token1.decimals),
        }

        // Attach _localData if available from pool's local data source
        // This allows Token resolver to access project and market data from localTokens.json
        const localData = (pool as V4PoolParent)?._localData || (poolParent as V4PoolParent)?._localData
        if (localData && typeof localData === 'object' && 'token1' in localData && localData.token1) {
          token1Data._localData = localData.token1
        }

        return token1Data
      }
      return null
    },

    token0Supply: async (parent: ResolversParentTypes['V4Pool']) => {
      const pool = getPoolFromParent(parent)
      if (pool && typeof pool === 'object' && 'totalValueLockedToken0' in pool && pool.totalValueLockedToken0 !== undefined && pool.totalValueLockedToken0 !== null) {
        // Convert BigDecimal to Float, safely handling NaN
        const value = safeParseFloat(pool.totalValueLockedToken0.toString())
        return value ?? 0
      }
      return 0
    },

    token1Supply: async (parent: ResolversParentTypes['V4Pool']) => {
      const pool = getPoolFromParent(parent)
      if (pool && typeof pool === 'object' && 'totalValueLockedToken1' in pool && pool.totalValueLockedToken1 !== undefined && pool.totalValueLockedToken1 !== null) {
        // Convert BigDecimal to Float, safely handling NaN
        const value = safeParseFloat(pool.totalValueLockedToken1.toString())
        return value ?? 0
      }
      return 0
    },

    totalLiquidity: async (parent: ResolversParentTypes['V4Pool']) => {
      const pool = getPoolFromParent(parent)
      if (!pool || typeof pool !== 'object') {
        return null
      }

      // First, try to get from totalLiquidityAmount (Amount object format from data source)
      if ('totalLiquidityAmount' in pool && pool.totalLiquidityAmount !== undefined && pool.totalLiquidityAmount !== null) {
        const totalLiquidityAmount = pool.totalLiquidityAmount as { value?: number | string; currency?: string; id?: string }
        if (totalLiquidityAmount && typeof totalLiquidityAmount === 'object' && 'value' in totalLiquidityAmount) {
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
      if ('totalLiquidity' in pool && pool.totalLiquidity !== undefined && pool.totalLiquidity !== null) {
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
      if ('totalValueLockedUSD' in pool && pool.totalValueLockedUSD !== undefined && pool.totalValueLockedUSD !== null) {
        // Handle both object format (Amount) and string/number format
        let value: number | null = null
        if (typeof pool.totalValueLockedUSD === 'object' && pool.totalValueLockedUSD !== null && 'value' in pool.totalValueLockedUSD) {
          value = safeParseFloat((pool.totalValueLockedUSD as { value?: number | string }).value?.toString())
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
     * 计算逻辑：
     * 1. 获取当前池的 TVL（totalValueLockedUSD）
     * 2. 获取 24 小时前的 TVL（从 poolDayDatas 获取）
     * 3. 计算百分比变化：((currentTvl - tvl24hAgo) / tvl24hAgo) * 100
     *
     * 缓存策略：
     * - 缓存键：v4PoolLiquidityChange24h:chain:poolId
     * - TTL：5 分钟（V4_POOL_LIQUIDITY_CHANGE_24H）
     * - 数据变化频率较高，使用较短的缓存时间
     */
    totalLiquidityPercentChange24h: async (
      parent: ResolversParentTypes['V4Pool'],
      _: unknown,
      graphQLContext: GraphQLContext
    ) => {
      const poolParent = parent as V4PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId || typeof poolId !== 'string') {
        return createAmount(0)
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 poolId
      const { chain: validatedChain, poolId: validatedPoolId } = getChainAndPoolIdFromContext(poolParent, graphQLContext)
      const poolIdLower = validatedPoolId || poolId.toLowerCase()

      try {
        // ✅ 使用统一的缓存键构建函数，确保类型一致性
        const cacheKey = buildV4PoolCacheKey(validatedChain, poolIdLower, 'liquidityChange24h')
        const cached = getCached<{ value: number; currency: typeof CurrencyEnum.Usd; __typename: typeof GraphQLTypename.Amount }>(cacheKey)
        if (cached) {
          getLogger().debug('V4Pool totalLiquidityPercentChange24h cache HIT', {
            chain: validatedChain,
            poolId: poolIdLower,
          })
          return cached
        }

        // Try to get pre-calculated value from parent first (e.g., from local data source)
        const preCalculated = getLiquidityPercentChange24hFromParent(poolParent)
        if (preCalculated !== null) {
          getLogger().debug('V4Pool totalLiquidityPercentChange24h: Using pre-calculated value from parent', {
            chain: validatedChain,
            poolId: poolIdLower,
            value: preCalculated.value,
          })
          // Cache the pre-calculated value
          setCached(cacheKey, preCalculated, CACHE_TTL.V4_POOL_LIQUIDITY_CHANGE_24H)
          return preCalculated
        }

        // Try to get current TVL from parent first (avoid unnecessary query)
        let currentTvl = getTvlFromParent(parent) ?? 0

        const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, getChainApolloClientOptionsFromContext(graphQLContext))

        // If not available from parent, fetch from subgraph
        if (currentTvl === 0) {
          const currentPoolResult = await chainClient.query({
            query: GET_V4_POOL_QUERY,
            variables: {
              poolId: poolIdLower,
            },
            fetchPolicy: 'network-only',
          })

          const currentPool = currentPoolResult.data?.pool || getPoolFromParent(parent)
          currentTvl =
            currentPool && typeof currentPool === 'object' && 'totalValueLockedUSD' in currentPool && currentPool.totalValueLockedUSD !== undefined && currentPool.totalValueLockedUSD !== null
              ? safeParseFloat(currentPool.totalValueLockedUSD.toString()) ?? 0
              : 0
        }

        // Get pool day data for 24h ago
        const dayDataResult = await chainClient.query({
          query: GET_V4_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: 2, // Get last 2 days to find 24h ago
          },
          fetchPolicy: 'network-only',
        })

        const dayData = dayDataResult.data?.poolDayDatas || []
        if (dayData.length < 2) {
          // Not enough historical data
          const result = createAmount(0)
          setCached(cacheKey, result, CACHE_TTL.V4_POOL_LIQUIDITY_CHANGE_24H)
          return result
        }

        // dayData is sorted desc, so [0] is most recent, [1] is 24h ago
        const day24hAgo = dayData[1]
        const tvl24hAgo =
          day24hAgo && typeof day24hAgo === 'object' && 'tvlUSD' in day24hAgo && day24hAgo.tvlUSD !== undefined && day24hAgo.tvlUSD !== null
            ? safeParseFloat(day24hAgo.tvlUSD.toString()) ?? 0
            : 0

        if (tvl24hAgo === 0) {
          const result = createAmount(0)
          setCached(cacheKey, result, CACHE_TTL.V4_POOL_LIQUIDITY_CHANGE_24H)
          return result
        }

        const percentChange = ((currentTvl - tvl24hAgo) / tvl24hAgo) * 100
        const result = createAmount(isNaN(percentChange) ? 0 : percentChange)

        // Cache the result
        setCached(cacheKey, result, CACHE_TTL.V4_POOL_LIQUIDITY_CHANGE_24H)

        return result
      } catch (error) {
        // validatedChain 和 poolIdLower 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError = errorMessage.includes('network') ||
                               errorMessage.includes('subgraph') ||
                               errorMessage.includes('ECONNREFUSED') ||
                               errorMessage.includes('timeout') ||
                               errorMessage.includes('fetch failed') ||
                               errorMessage.includes('Failed to fetch')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V4Pool totalLiquidityPercentChange24h: Validation failed, returning 0', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
          })
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug('V4Pool totalLiquidityPercentChange24h: Subgraph unavailable, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
          })
        } else {
          // Non-network errors are actual problems, log as warning
          getLogger().warn('V4Pool totalLiquidityPercentChange24h: Error calculating, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
          })
        }
        return createAmount(0)
      }
    },

    /**
     * Calculate cumulative volume for a given duration
     *
     * 计算逻辑：
     * 1. 对于短时间窗口（FiveMinute, Hour）：使用 HourData 聚合
     * 2. 对于长时间窗口（Day, Week, Month, Year, Max）：使用 DayData 聚合
     * 3. 累加所有时间段的 volumeUSD
     *
     * 缓存策略：
     * - 缓存键：v4PoolCumulativeVolume:chain:poolId:duration
     * - TTL：5 分钟（V4_POOL_CUMULATIVE_VOLUME）
     * - 成交量数据变化频率较高，使用较短的缓存时间
     */
    cumulativeVolume: async (
      parent: ResolversParentTypes['V4Pool'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext
    ) => {
      const poolParent = parent as V4PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId || typeof poolId !== 'string') {
        return createAmount(0)
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 poolId
      const { chain: validatedChain, poolId: validatedPoolId } = getChainAndPoolIdFromContext(poolParent, graphQLContext)
      const poolIdLower = validatedPoolId || poolId.toLowerCase()
      const days = durationToDays(duration)

      try {
        // ✅ 使用统一的缓存键构建函数，确保类型一致性
        const cacheKey = buildV4PoolCacheKey(validatedChain, poolIdLower, `cumulativeVolume:${duration}`)
        const cached = getCached<{ value: number; currency: typeof CurrencyEnum.Usd; __typename: typeof GraphQLTypename.Amount }>(cacheKey)
        if (cached) {
          getLogger().debug('V4Pool cumulativeVolume cache HIT', {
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
          getLogger().debug('V4Pool cumulativeVolume: Using pre-calculated value from parent', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
            value: preCalculated.value,
          })
          // Cache the pre-calculated value
          setCached(cacheKey, preCalculated, CACHE_TTL.V4_POOL_CUMULATIVE_VOLUME)
          return preCalculated
        }

        const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, getChainApolloClientOptionsFromContext(graphQLContext))

        // For short durations, use hour data
        if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
          const hourResult = await chainClient.query({
            query: GET_V4_POOL_HOUR_DATA_QUERY,
            variables: {
              poolId: poolIdLower,
              hours: duration === HistoryDurationEnum.FiveMinute ? 1 : 24,
            },
            fetchPolicy: 'network-only',
          })

          const hourData = hourResult.data?.poolHourDatas || []
          let totalVolume = 0
          for (const hour of hourData) {
            if (hour && typeof hour === 'object' && 'volumeUSD' in hour && hour.volumeUSD !== undefined && hour.volumeUSD !== null) {
              const volume = safeParseFloat(hour.volumeUSD.toString())
              if (volume !== null && !isNaN(volume) && isFinite(volume)) {
                totalVolume += volume
              }
            }
          }

          const result = createAmount(isNaN(totalVolume) || !isFinite(totalVolume) ? 0 : totalVolume)
          setCached(cacheKey, result, CACHE_TTL.V4_POOL_CUMULATIVE_VOLUME)
          return result
        }

        // For longer durations, use day data
        const result = await chainClient.query({
          query: GET_V4_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.poolDayDatas || []

        let totalVolume = 0
        for (const day of dayData) {
          if (day && typeof day === 'object' && 'volumeUSD' in day && day.volumeUSD !== undefined && day.volumeUSD !== null) {
            const volume = safeParseFloat(day.volumeUSD.toString())
            if (volume !== null && !isNaN(volume) && isFinite(volume)) {
              totalVolume += volume
            }
          }
        }

        const finalResult = createAmount(isNaN(totalVolume) || !isFinite(totalVolume) ? 0 : totalVolume)
        setCached(cacheKey, finalResult, CACHE_TTL.V4_POOL_CUMULATIVE_VOLUME)
        return finalResult
      } catch (error) {
        // validatedChain 和 poolIdLower 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError = errorMessage.includes('network') ||
                               errorMessage.includes('subgraph') ||
                               errorMessage.includes('ECONNREFUSED') ||
                               errorMessage.includes('timeout') ||
                               errorMessage.includes('fetch failed') ||
                               errorMessage.includes('Failed to fetch')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V4Pool cumulativeVolume: Validation failed, returning 0', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug('V4Pool cumulativeVolume: Subgraph unavailable, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else {
          // Non-network errors are actual problems, log as warning
          getLogger().warn('V4Pool cumulativeVolume: Error calculating, returning 0', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        }
        return createAmount(0)
      }
    },

    /**
     * Get historical volume as time series
     */
    historicalVolume: async (
      parent: ResolversParentTypes['V4Pool'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext
    ) => {
      const poolParent = parent as V4PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId || typeof poolId !== 'string') {
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 poolId
      const { chain: validatedChain, poolId: validatedPoolId } = getChainAndPoolIdFromContext(poolParent, graphQLContext)
      const poolIdLower = validatedPoolId || poolId.toLowerCase()
      const days = durationToDays(duration)

      try {
        // ✅ 使用统一的缓存键构建函数，确保类型一致性
        const cacheKey = buildV4PoolCacheKey(validatedChain, poolIdLower, `historicalVolume:${duration}`)
        const cached = getCached<Array<ResolversParentTypes['TimestampedAmount']>>(cacheKey)
        if (cached && Array.isArray(cached)) {
          getLogger().debug('V4Pool historicalVolume cache HIT', {
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
            count: cached.length,
          })
          return cached
        }

        const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, getChainApolloClientOptionsFromContext(graphQLContext))

        // For short durations, use hour data
        if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
          const result = await chainClient.query({
            query: GET_V4_POOL_HOUR_DATA_QUERY,
            variables: {
              poolId: poolIdLower,
              hours: duration === HistoryDurationEnum.FiveMinute ? 1 : 24,
            },
            fetchPolicy: 'network-only',
          })

          const hourData = result.data?.poolHourDatas || []
          const mappedData = hourData
            .reverse() // Sort chronologically
            .map((hour: { periodStartUnix?: number | string; volumeUSD?: number | string } | undefined | null) => {
              const timestamp = hour && typeof hour === 'object' && 'periodStartUnix' in hour && hour.periodStartUnix !== undefined && hour.periodStartUnix !== null
                ? typeof hour.periodStartUnix === 'number'
                  ? Math.floor(hour.periodStartUnix)
                  : parseInt(hour.periodStartUnix.toString(), 10)
                : 0
              const value = hour && typeof hour === 'object' && 'volumeUSD' in hour && hour.volumeUSD !== undefined && hour.volumeUSD !== null
                ? safeParseFloat(hour.volumeUSD.toString()) ?? 0
                : 0
              return {
                timestamp: isNaN(timestamp) ? 0 : timestamp,
                value: isNaN(value) ? 0 : value,
                currency: CurrencyEnum.Usd,
                __typename: GraphQLTypename.TimestampedAmount,
              }
            })

          // Cache the result
          if (mappedData.length > 0) {
            setCached(cacheKey, mappedData, CACHE_TTL.V4_POOL_DATA)
          }
          return mappedData
        }

        // For longer durations, use day data
        const result = await chainClient.query({
          query: GET_V4_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.poolDayDatas || []
        const mappedData = dayData
          .reverse() // Sort chronologically
          .map((day: { date?: number | string; volumeUSD?: number | string } | undefined | null) => {
            const timestamp = day && typeof day === 'object' && 'date' in day && day.date !== undefined && day.date !== null
              ? typeof day.date === 'number'
                ? Math.floor(day.date)
                : parseInt(day.date.toString(), 10)
              : 0
            const value = day && typeof day === 'object' && 'volumeUSD' in day && day.volumeUSD !== undefined && day.volumeUSD !== null
              ? safeParseFloat(day.volumeUSD.toString()) ?? 0
              : 0
            return {
              timestamp: isNaN(timestamp) ? 0 : timestamp,
              value: isNaN(value) ? 0 : value,
              currency: CurrencyEnum.Usd,
              __typename: GraphQLTypename.TimestampedAmount,
            }
          })

        // Cache the result
        if (mappedData.length > 0) {
          setCached(cacheKey, mappedData, CACHE_TTL.V4_POOL_DATA)
        }
        return mappedData
      } catch (error) {
        // validatedChain 和 poolIdLower 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError = errorMessage.includes('network') ||
                               errorMessage.includes('subgraph') ||
                               errorMessage.includes('ECONNREFUSED') ||
                               errorMessage.includes('timeout') ||
                               errorMessage.includes('fetch failed') ||
                               errorMessage.includes('Failed to fetch')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V4Pool historicalVolume: Validation failed, returning empty array', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug('V4Pool historicalVolume: Subgraph unavailable, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else {
          // Non-network errors are actual problems, log as warning (not error to avoid spam)
          getLogger().warn('V4Pool historicalVolume: Error fetching data, returning empty array', {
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
      parent: ResolversParentTypes['V4Pool'],
      { duration }: { duration: HistoryDuration },
      graphQLContext: GraphQLContext
    ) => {
      const poolParent = parent as V4PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId || typeof poolId !== 'string') {
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 poolId
      const { chain: validatedChain, poolId: validatedPoolId } = getChainAndPoolIdFromContext(poolParent, graphQLContext)
      const poolIdLower = validatedPoolId || poolId.toLowerCase()
      const days = durationToDays(duration)

      try {
        const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, getChainApolloClientOptionsFromContext(graphQLContext))

        // For short durations, use hour data
        if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
          const result = await chainClient.query({
            query: GET_V4_POOL_HOUR_DATA_QUERY,
            variables: {
              poolId: poolIdLower,
              hours: duration === HistoryDurationEnum.FiveMinute ? 1 : 24,
            },
            fetchPolicy: 'network-only',
          })

          const hourData = result.data?.poolHourDatas || []
          return hourData
            .reverse()
            .map(
              (
                hour:
                  | {
                      periodStartUnix?: number | string
                      token0Price?: number | string
                      token1Price?: number | string
                      sqrtPrice?: number | string
                      tick?: number | string | null
                    }
                  | undefined
                  | null,
              ) => {
              const timestamp =
                hour && typeof hour === 'object' && 'periodStartUnix' in hour && hour.periodStartUnix !== undefined && hour.periodStartUnix !== null
                  ? typeof hour.periodStartUnix === 'number'
                    ? Math.floor(hour.periodStartUnix)
                    : parseInt(hour.periodStartUnix.toString(), 10)
                  : 0
              const finalTimestamp = isNaN(timestamp) ? 0 : timestamp
              const { token0Price: finalToken0Price, token1Price: finalToken1Price } =
                timestampedPoolPricesFromV4SubgraphRow(hour ?? {}, poolParent)
              return {
                id: `poolPrice:${poolIdLower}:${finalTimestamp}`,
                timestamp: finalTimestamp,
                token0Price: finalToken0Price,
                token1Price: finalToken1Price,
                poolId: poolIdLower,
                __typename: GraphQLTypename.TimestampedPoolPrice,
              }
            })
        }

        // For longer durations, use day data
        const result = await chainClient.query({
          query: GET_V4_POOL_DAY_DATA_QUERY,
          variables: {
            poolId: poolIdLower,
            days: Math.ceil(days),
          },
          fetchPolicy: 'network-only',
        })

        const dayData = result.data?.poolDayDatas || []
        return dayData
          .reverse()
          .map(
            (
              day:
                | {
                    date?: number | string
                    token0Price?: number | string
                    token1Price?: number | string
                    sqrtPrice?: number | string
                    tick?: number | string | null
                  }
                | undefined
                | null,
            ) => {
            const timestamp =
              day && typeof day === 'object' && 'date' in day && day.date !== undefined && day.date !== null
                ? typeof day.date === 'number'
                  ? Math.floor(day.date)
                  : parseInt(day.date.toString(), 10)
                : 0
            const finalTimestamp = isNaN(timestamp) ? 0 : timestamp
            const { token0Price: finalToken0Price, token1Price: finalToken1Price } =
              timestampedPoolPricesFromV4SubgraphRow(day ?? {}, poolParent)
            return {
              id: `price_${poolIdLower}_${finalTimestamp}`,
              timestamp: finalTimestamp,
              token0Price: finalToken0Price,
              token1Price: finalToken1Price,
            }
          })
      } catch (error) {
        // validatedChain 和 poolIdLower 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)
        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError = errorMessage.includes('network') ||
                               errorMessage.includes('subgraph') ||
                               errorMessage.includes('ECONNREFUSED') ||
                               errorMessage.includes('timeout') ||
                               errorMessage.includes('fetch failed') ||
                               errorMessage.includes('Failed to fetch')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V4Pool priceHistory: Validation failed, returning empty array', {
            error: error.message,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug('V4Pool priceHistory: Subgraph unavailable, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: poolIdLower,
            duration,
          })
        } else {
          // Non-network errors are actual problems, log as warning
          getLogger().warn('V4Pool priceHistory: Error fetching data, returning empty array', {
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
     * Get pool transactions (merge Swap, ModifyLiquidity)
     * Supports orderBy, asc, after for sortable pagination (WEB-3706)
     */
    transactions: async (
      parent: ResolversParentTypes['V4Pool'],
      { first, timestampCursor, orderBy, asc, after }: {
        first: number
        timestampCursor?: number
        orderBy?: string | null
        asc?: boolean | null
        after?: string | null
      },
      graphQLContext: GraphQLContext
    ) => {
      const poolParent = parent as V4PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId || typeof poolId !== 'string') {
        getLogger().debug('V4Pool transactions: Missing poolId, returning empty array', {
          poolId: poolId || 'undefined',
        })
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 poolId
      const { chain: validatedChain, poolId: validatedPoolId } = getChainAndPoolIdFromContext(poolParent, graphQLContext)
      const normalizedPoolId = validatedPoolId || poolId.toLowerCase()
      const firstValue = Math.max(0, Math.floor(first))
      const timestampFilter = timestampCursor !== undefined ? Math.floor(timestampCursor) : 9999999999

      try {
        const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, getChainApolloClientOptionsFromContext(graphQLContext))

        const pool = getPoolFromParent(parent)
        const poolData = pool || parent

        // Fetch all transaction types in parallel using Promise.allSettled for graceful error handling
        // This allows partial success: if one query fails, others can still succeed
        // Note: V4 queries support timestampCursor for server-side filtering
        // We fetch more than requested (first * 3) to account for filtering and deduplication
        const fetchCount = firstValue > 0 ? firstValue * 3 : 0
        const [swapsResult, modifyLiquiditysResult] = await Promise.allSettled([
          chainClient.query({
            query: GET_V4_POOL_SWAPS_QUERY,
            variables: {
              poolId: normalizedPoolId,
              first: fetchCount,
              timestampCursor: timestampFilter,
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
          chainClient.query({
            query: GET_V4_POOL_MODIFY_LIQUIDITYS_QUERY,
            variables: {
              poolId: normalizedPoolId,
              first: fetchCount,
              timestampCursor: timestampFilter,
            },
            fetchPolicy: 'network-only',
            errorPolicy: 'all', // Return partial results even if there are GraphQL errors
          }),
        ])

        // Process results with graceful error handling
        // Extract successful results and log errors for failed queries
        let swaps: Array<ReturnType<typeof transformV3V4Swap>> = []
        let modifyLiquiditys: Array<ReturnType<typeof transformV4ModifyLiquidity>> = []

        // Process swaps result
        if (swapsResult.status === 'fulfilled') {
          if (swapsResult.value.errors && swapsResult.value.errors.length > 0) {
            getLogger().debug('V4Pool transactions: GraphQL errors fetching swaps', {
              chain: validatedChain,
              poolId: normalizedPoolId,
              errors: swapsResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          swaps = (swapsResult.value.data?.swaps || []).map((swap: Record<string, unknown>) => {
            const swapData = { ...swap, pool: poolData } as unknown as SubgraphV3V4Swap
            return transformV3V4Swap(swapData, validatedChain, ProtocolVersionEnum.V4)
          })
        } else {
          const errorMessage = swapsResult.reason instanceof Error ? swapsResult.reason.message : String(swapsResult.reason)
          getLogger().debug('V4Pool transactions: Failed to fetch swaps', {
            chain: validatedChain,
            poolId: normalizedPoolId,
            error: errorMessage,
          })
        }

        // Process modifyLiquiditys result
        if (modifyLiquiditysResult.status === 'fulfilled') {
          if (modifyLiquiditysResult.value.errors && modifyLiquiditysResult.value.errors.length > 0) {
            getLogger().debug('V4Pool transactions: GraphQL errors fetching modifyLiquiditys', {
              chain: validatedChain,
              poolId: normalizedPoolId,
              errors: modifyLiquiditysResult.value.errors.map((e) => e.message).join('; '),
            })
          }
          modifyLiquiditys = (modifyLiquiditysResult.value.data?.modifyLiquiditys || []).map((modifyLiquidity: Record<string, unknown>) => {
            const modifyLiquidityData = { ...modifyLiquidity, pool: poolData } as unknown as SubgraphV4ModifyLiquidity
            return transformV4ModifyLiquidity(modifyLiquidityData, validatedChain)
          })
        } else {
          const errorMessage = modifyLiquiditysResult.reason instanceof Error ? modifyLiquiditysResult.reason.message : String(modifyLiquiditysResult.reason)
          getLogger().debug('V4Pool transactions: Failed to fetch modifyLiquiditys', {
            chain: validatedChain,
            poolId: normalizedPoolId,
            error: errorMessage,
          })
        }

        const allTransactions = [...swaps, ...modifyLiquiditys]

        // Remove duplicates by ID
        const uniqueTransactions = Array.from(new Map(allTransactions.map((tx) => [tx.id, tx])).values())

        const orderByVal = (orderBy as string) ?? PoolTransactionSortableFieldEnum.Timestamp
        const ascVal = asc ?? false

        let sorted: typeof uniqueTransactions
        if (after || (orderByVal !== PoolTransactionSortableFieldEnum.Timestamp) || ascVal) {
          sorted = filterSortAndTake(uniqueTransactions, orderByVal, ascVal, after ?? null, firstValue)
        } else {
          sorted = uniqueTransactions
            .filter((tx: { timestamp?: number } | undefined | null) => tx !== null && tx !== undefined)
            .sort((a: { timestamp?: number } | undefined | null, b: { timestamp?: number } | undefined | null) => {
              const aTime = a?.timestamp ?? 0
              const bTime = b?.timestamp ?? 0
              return bTime - aTime
            })
            .slice(0, firstValue)
        }

        if (sorted.length > 0) {
          getLogger().debug('V4Pool transactions: Successfully fetched transactions', {
            chain: validatedChain,
            poolId: normalizedPoolId,
            count: sorted.length,
            first,
            timestampCursor,
          })
        }

        return sorted
      } catch (error) {
        // validatedChain 和 normalizedPoolId 已经在 try 块外定义
        const errorMessage = error instanceof Error ? error.message : String(error)
        const isNetworkError = errorMessage.includes('network') ||
                               errorMessage.includes('subgraph') ||
                               errorMessage.includes('ECONNREFUSED') ||
                               errorMessage.includes('timeout') ||
                               errorMessage.includes('Failed to fetch') ||
                               errorMessage.includes('GraphQL error')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V4Pool transactions: Validation failed, returning empty array', {
            error: error.message,
            chain: validatedChain,
            poolId: normalizedPoolId,
          })
        } else if (isNetworkError) {
          // Network/subgraph errors are common and expected - log at debug level
          getLogger().debug('V4Pool transactions: Subgraph unavailable, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: normalizedPoolId,
            note: 'Transactions data is only available from subgraph, not in local data sources',
          })
        } else {
          // Other errors (parsing, transformation, etc.) - log at warn level
          getLogger().warn('V4Pool transactions: Error fetching transactions, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: normalizedPoolId,
            errorType: error instanceof Error ? error.constructor.name : typeof error,
          })
        }

        return []
      }
    },

    /**
     * Get pool ticks (liquidity distribution)
     *
     * Fetches ticks from V4 subgraph with fallback to empty array if unavailable.
     * Ticks data is not available in local data sources, so we rely on subgraph.
     *
     * GraphQL Schema: ticks(skip: Int, first: Int): [V4PoolTick]
     * V4PoolTick: { id: ID!, tickIdx: Int, liquidityGross: String, liquidityNet: String, price0: String, price1: String }
     */
    ticks: async (
      parent: ResolversParentTypes['V4Pool'],
      { skip, first }: { skip?: number; first?: number },
      graphQLContext: GraphQLContext
    ) => {
      const poolParent = parent as V4PoolParent
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId || typeof poolId !== 'string') {
        getLogger().debug('V4Pool ticks: Missing poolId, returning empty array', {
          poolId: poolId || 'undefined',
        })
        return []
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 poolId
      const { chain: validatedChain, poolId: validatedPoolId } = getChainAndPoolIdFromContext(poolParent, graphQLContext)
      const normalizedPoolId = validatedPoolId || poolId.toLowerCase()
      const skipValue = skip !== undefined ? Math.max(0, Math.floor(skip)) : 0
      const firstValue = first !== undefined ? Math.max(0, Math.floor(first)) : 100

      // Chain-specific timeout for ticks (BNB subgraph can be slow; env SUBGRAPH_TICKS_TIMEOUT_BNB)
      const chainIdNum = getChainId(validatedChain) as number
      const ticksTimeoutEnv = chainIdNum === 56 ? process.env.SUBGRAPH_TICKS_TIMEOUT_BNB : undefined
      const ticksTimeoutMs = ticksTimeoutEnv ? parseInt(ticksTimeoutEnv, 10) : undefined
      const ticksClientOptions = {
        ...getChainApolloClientOptionsFromContext(graphQLContext),
        ...(ticksTimeoutMs != null && ticksTimeoutMs > 0 ? { queryTimeout: ticksTimeoutMs } : {}),
      }

      try {
        const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, ticksClientOptions)

        // Query ticks from V4 subgraph
        // Note: V4 subgraph uses 'pool' field (not 'poolAddress') to reference the Pool entity
        // The poolId should match the Pool.id field in the subgraph
        const result = await chainClient.query({
          query: GET_V4_POOL_TICKS_QUERY,
          variables: {
            poolId: normalizedPoolId,
            first: firstValue,
            skip: skipValue,
          },
          fetchPolicy: 'network-only',
        })

        const ticks = result.data?.ticks || []

        // Transform ticks to match GraphQL schema exactly
        // V4PoolTick: { id: ID!, tickIdx: Int, liquidityGross: String, liquidityNet: String, price0: String, price1: String }
        // Note: V4PoolTick does NOT include poolId field (unlike V3PoolTick which includes poolId)
        const transformedTicks = ticks.map((tick: {
          id?: string
          tickIdx?: number | string | null
          liquidityGross?: number | string | null
          liquidityNet?: number | string | null
          price0?: number | string | null
          price1?: number | string | null
        } | undefined | null): ResolversParentTypes['V4PoolTick'] | null => {
          if (!tick || typeof tick !== 'object') {
            return null
          }

          // Parse tickIdx (required field, but can be null in schema)
          let tickIdx: number | null = null
          if (tick.tickIdx !== undefined && tick.tickIdx !== null) {
            const parsed = typeof tick.tickIdx === 'number'
              ? tick.tickIdx
              : parseInt(String(tick.tickIdx), 10)
            tickIdx = isNaN(parsed) ? null : parsed
          }

          // Generate id if missing (required field)
          const tickId = tick.id || (tickIdx !== null
            ? `v4Tick:${normalizedPoolId}:${tickIdx}`
            : `v4Tick:${normalizedPoolId}:${getCurrentTimestamp()}`)

          // Convert all numeric fields to strings as per schema
          const liquidityGross = tick.liquidityGross !== undefined && tick.liquidityGross !== null
            ? String(tick.liquidityGross)
            : '0'
          const liquidityNet = tick.liquidityNet !== undefined && tick.liquidityNet !== null
            ? String(tick.liquidityNet)
            : '0'
          let price0 =
            tick.price0 !== undefined && tick.price0 !== null
              ? String(tick.price0)
              : '0'
          let price1 =
            tick.price1 !== undefined && tick.price1 !== null
              ? String(tick.price1)
              : '0'
          if (tickIdx !== null && Number.isInteger(tickIdx)) {
            try {
              const p = v4TickEntityPricesFromTickIdx(tickIdx, { maxFractionDigits: 18 })
              price0 = p.price0
              price1 = p.price1
            } catch {
              // keep subgraph strings
            }
          }

          // Return exactly as per GraphQL schema (no poolId field)
          return {
            id: tickId,
            tickIdx,
            liquidityGross,
            liquidityNet,
            price0,
            price1,
            __typename: GraphQLTypename.V4PoolTick,
          } as ResolversParentTypes['V4PoolTick']
        }).filter((tick: ResolversParentTypes['V4PoolTick'] | null): tick is ResolversParentTypes['V4PoolTick'] => tick !== null)

        if (transformedTicks.length > 0) {
          getLogger().debug('V4Pool ticks: Successfully fetched ticks', {
            chain: validatedChain,
            poolId: normalizedPoolId,
            count: transformedTicks.length,
            skip: skipValue,
            first: firstValue,
          })
        }

        return transformedTicks
      } catch (error) {
        // Log error but return empty array (ticks are optional data)
        // This is expected when subgraph is unavailable or pool doesn't have ticks
        const errorMessage = error instanceof Error ? error.message : String(error)
        const isNetworkError = errorMessage.includes('network') ||
                               errorMessage.includes('subgraph') ||
                               errorMessage.includes('ECONNREFUSED') ||
                               errorMessage.includes('timeout') ||
                               errorMessage.includes('Failed to fetch') ||
                               errorMessage.includes('GraphQL error')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('V4Pool ticks: Validation failed, returning empty array', {
            error: error.message,
            chain: validatedChain,
            poolId: normalizedPoolId,
          })
        } else if (isNetworkError) {
          // Network/subgraph errors are common and expected - log at debug level
          getLogger().debug('V4Pool ticks: Subgraph unavailable, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: normalizedPoolId,
            note: 'Ticks data is only available from subgraph, not in local data sources',
          })
        } else {
          // Other errors (parsing, etc.) - log at warn level
          getLogger().warn('V4Pool ticks: Error fetching ticks, returning empty array', {
            error: errorMessage,
            chain: validatedChain,
            poolId: normalizedPoolId,
            errorType: error instanceof Error ? error.constructor.name : typeof error,
          })
        }

        return []
      }
    },

    /**
     * Get rewards campaign (if available)
     * Rewards campaign data is fetched from V4 subgraph first,
     * then external rewards service with graceful degradation.
     */
    rewardsCampaign: async (parent: ResolversParentTypes['V4Pool'], _: unknown, graphQLContext: GraphQLContext) => {
      const poolParent = parent as V4PoolParent
      const pool = getPoolFromParent(poolParent)
      const poolId = getPoolIdFromParent(poolParent)
      if (!poolId || typeof poolId !== 'string') {
        return null
      }

      // ✅ 从 GraphQLContext 和 parent 获取 chain 和 poolId
      const { chain: validatedChain, poolId: validatedPoolId } = getChainAndPoolIdFromContext(poolParent, graphQLContext)
      const poolIdLower = validatedPoolId || poolId.toLowerCase()

      try {
        // Try to get from local data first
        const localData = (pool as V4PoolParent)?._localData || (parent as V4PoolParent)?._localData
        if (localData && typeof localData === 'object' && 'rewardsCampaign' in localData && localData.rewardsCampaign !== undefined && localData.rewardsCampaign !== null) {
          const rewardsCampaign = localData.rewardsCampaign as {
            id?: string
            boostedApr?: number | string
            startTimestamp?: number | string
            endTimestamp?: number | string
            totalRewardAllocation?: string | number
            distributedRewards?: string | number
            [key: string]: unknown
          }
          getLogger().debug('V4Pool.rewardsCampaign: Using data from local source', { poolId: poolIdLower, chain: validatedChain })
          return {
            id: (rewardsCampaign.id && typeof rewardsCampaign.id === 'string' ? rewardsCampaign.id : `rewards_${poolIdLower}`),
            boostedApr: typeof rewardsCampaign.boostedApr === 'number' ? rewardsCampaign.boostedApr : typeof rewardsCampaign.boostedApr === 'string' ? parseFloat(rewardsCampaign.boostedApr) || 0 : 0,
            startTimestamp: typeof rewardsCampaign.startTimestamp === 'number' ? rewardsCampaign.startTimestamp : typeof rewardsCampaign.startTimestamp === 'string' ? parseInt(rewardsCampaign.startTimestamp, 10) || null : null,
            endTimestamp: typeof rewardsCampaign.endTimestamp === 'number' ? rewardsCampaign.endTimestamp : typeof rewardsCampaign.endTimestamp === 'string' ? parseInt(rewardsCampaign.endTimestamp, 10) || null : null,
            totalRewardAllocation: rewardsCampaign.totalRewardAllocation?.toString() || '0',
            distributedRewards: rewardsCampaign.distributedRewards?.toString() || '0',
            __typename: GraphQLTypename.RewardsCampaign,
          }
        }

        // poolIdLower 已经在函数开始处定义
        const cacheKey = CacheKeys.v4RewardsCampaign(validatedChain, poolIdLower)

        // Check cache first (using unified cache system)
        const cached = getCached<RewardsCampaignData | null>(cacheKey)
        if (cached !== null) {
          if (cached) {
            // Ensure __typename is set for GraphQL type identification
            return {
              ...cached,
              __typename: GraphQLTypename.RewardsCampaign,
            }
          }
          // Cached null, return null
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug('V4Pool.rewardsCampaign: No rewards data available (cached)', {
              poolId: poolIdLower,
              chain: validatedChain,
            })
          }
          return null
        }

        // Attempt to fetch from external rewards service
        // Note: This will return null if service is not implemented
        // fetchV4PoolRewardsCampaign will handle caching internally
        const rewardsData = await fetchV4PoolRewardsCampaign(validatedChain, poolIdLower)

        if (!rewardsData) {
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug('V4Pool.rewardsCampaign: No rewards data available', {
              poolId: poolIdLower,
              chain: validatedChain,
              note: 'No active rewards campaign found in V4 subgraph or fallback rewards API',
            })
          }
          return null
        }

        // Ensure __typename is set for GraphQL type identification
        return {
          ...rewardsData,
          __typename: GraphQLTypename.RewardsCampaign,
        }
      } catch (error) {
        // Graceful degradation: return null on error instead of throwing
        // poolIdLower 已经在 try 块外定义
        getLogger().debug('Error fetching V4Pool rewardsCampaign:', {
          error: error instanceof Error ? error.message : String(error),
          poolId: poolIdLower,
          chain: validatedChain,
        })
        return null
      }
    },
  },

  V4PoolHook: {
    /**
     * Resolve V4PoolHook.id field
     * Schema: id: ID! (non-nullable)
     *
     * ⚠️ 重要：确保返回有效的字符串，不能是 NaN 或其他无效值
     * 前端可能会将 id 转换为 BigInt，所以必须是有效的字符串
     *
     * @param {ResolversParentTypes['V4PoolHook']} parent - V4PoolHook parent object
     * @returns {string} Valid ID string (never NaN or null)
     */
    id: (parent: ResolversParentTypes['V4PoolHook']): string => {
      if (!parent || typeof parent !== 'object') {
        return ''
      }

      const id = parent.id

      // ✅ 如果 id 是字符串，直接返回（确保不是空字符串）
      if (typeof id === 'string' && id.trim().length > 0) {
        return id.trim()
      }

      // ✅ 如果 id 是数字，转换为字符串（但确保不是 NaN）
      if (typeof id === 'number') {
        if (isNaN(id) || !isFinite(id)) {
          // ⚠️ 如果 id 是 NaN 或 Infinity，返回空字符串（而不是 "NaN"）
          return ''
        }
        return String(id)
      }

      // ✅ 尝试从 address 字段获取（作为后备）
      if ('address' in parent && parent.address && typeof parent.address === 'string') {
        return parent.address.trim()
      }

      // ✅ 如果所有都失败，返回空字符串（而不是 null 或 "NaN"）
      return ''
    },

    /**
     * Resolve V4PoolHook.address field
     * Schema: address: String! (non-nullable)
     *
     * ⚠️ 重要：确保返回有效的地址字符串，不能是 NaN 或其他无效值
     *
     * @param {ResolversParentTypes['V4PoolHook']} parent - V4PoolHook parent object
     * @returns {string} Valid address string (never NaN or null)
     */
    address: (parent: ResolversParentTypes['V4PoolHook']): string => {
      if (!parent || typeof parent !== 'object') {
        return ''
      }

      const address = parent.address

      // ✅ 如果 address 是字符串，直接返回（确保不是空字符串）
      if (typeof address === 'string' && address.trim().length > 0) {
        return address.trim()
      }

      // ✅ 如果 address 是数字，转换为字符串（但确保不是 NaN）
      if (typeof address === 'number') {
        if (isNaN(address) || !isFinite(address)) {
          // ⚠️ 如果 address 是 NaN 或 Infinity，返回空字符串（而不是 "NaN"）
          return ''
        }
        return String(address)
      }

      // ✅ 如果所有都失败，返回空字符串（而不是 null 或 "NaN"）
      return ''
    },
  },

  RewardsCampaign: {
    id: (parent: ResolversParentTypes['RewardsCampaign']) => {
      if (parent && typeof parent === 'object' && 'id' in parent && parent.id !== undefined && parent.id !== null) {
        return typeof parent.id === 'string' ? parent.id : String(parent.id)
      }
      return ''
    },
    boostedApr: (parent: ResolversParentTypes['RewardsCampaign']) => {
      if (parent && typeof parent === 'object' && 'boostedApr' in parent && parent.boostedApr !== undefined && parent.boostedApr !== null) {
        const apr = typeof parent.boostedApr === 'number' ? parent.boostedApr : parseFloat(String(parent.boostedApr))
        return isNaN(apr) ? 0 : apr
      }
      return 0
    },
    startTimestamp: (parent: ResolversParentTypes['RewardsCampaign']) => {
      if (parent && typeof parent === 'object' && 'startTimestamp' in parent && parent.startTimestamp !== undefined && parent.startTimestamp !== null) {
        const timestamp = typeof parent.startTimestamp === 'number' ? parent.startTimestamp : parseInt(String(parent.startTimestamp), 10)
        return isNaN(timestamp) ? null : timestamp
      }
      return null
    },
    endTimestamp: (parent: ResolversParentTypes['RewardsCampaign']) => {
      if (parent && typeof parent === 'object' && 'endTimestamp' in parent && parent.endTimestamp !== undefined && parent.endTimestamp !== null) {
        const timestamp = typeof parent.endTimestamp === 'number' ? parent.endTimestamp : parseInt(String(parent.endTimestamp), 10)
        return isNaN(timestamp) ? null : timestamp
      }
      return null
    },
    totalRewardAllocation: (parent: ResolversParentTypes['RewardsCampaign']) => {
      if (parent && typeof parent === 'object' && 'totalRewardAllocation' in parent && parent.totalRewardAllocation !== undefined && parent.totalRewardAllocation !== null) {
        return typeof parent.totalRewardAllocation === 'string' ? parent.totalRewardAllocation : String(parent.totalRewardAllocation)
      }
      return null
    },
    distributedRewards: (parent: ResolversParentTypes['RewardsCampaign']) => {
      if (parent && typeof parent === 'object' && 'distributedRewards' in parent && parent.distributedRewards !== undefined && parent.distributedRewards !== null) {
        return typeof parent.distributedRewards === 'string' ? parent.distributedRewards : String(parent.distributedRewards)
      }
      return null
    },
  },
}
