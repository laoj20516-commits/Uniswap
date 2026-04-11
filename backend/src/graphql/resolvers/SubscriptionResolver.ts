/**
 * Subscription Resolver
 *
 * Resolves Subscription type as defined in schema.ts:
 *   type Subscription {
 *     onAssetActivity(subscriptionId: ID!, addresses: [String!]!): AssetActivity
 *   }
 *
 * Uses extractFieldArguments and resolveFieldCache (与 QueryResolver / MutationResolver 一致).
 * Parameters align with the query document via extractFieldArguments(info).
 *
 * Note: GraphQL Subscriptions require a PubSub implementation (e.g., graphql-subscriptions)
 * This resolver provides the structure, but actual subscription handling depends on
 * the Apollo Server configuration and PubSub setup.
 */

import type { GraphQLResolveInfo } from 'graphql'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Maybe, TransactionType, Currency } from '../../types/graphql.js'
import { Chain } from '../../types/chain.js'
import { GraphQLTypename, ActivityType, TransactionType as TransactionTypeEnum, Currency as CurrencyEnum, SubscriptionType as SubscriptionTypeEnum } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { generateTimestamp, getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'
import { extractFieldArguments } from '../utils/extractFieldsFromInfo.js'
import {
  getResolvedFieldCacheKey,
  getCachedForResolvedField,
  hasResolvedFieldCacheKey,
} from '../utils/resolveFieldCache.js'
import type { GraphQLContext } from '../server.js'
import type { SubscriptionOnAssetActivityArgs } from '../../types/graphql.queries.js'
/**
 * Helper function to create error context for logging
 */
function createErrorContext(operation: string, params: Record<string, unknown>): Record<string, unknown> {
  return {
    operation,
    ...params,
    timestamp: String(generateTimestamp('unix')),
  }
}

/**
 * ✅ 类型守卫：检查是否为 TransactionDetails
 * 根据 schema.ts:1056-1068，TransactionDetails 有 'from' 和 'to' 字段
 */
function isTransactionDetails(
  details: ResolversParentTypes['ActivityDetails']
): details is ResolversParentTypes['TransactionDetails'] {
  return (
    typeof details === 'object' &&
    details !== null &&
    'from' in details &&
    'to' in details &&
    typeof (details as Record<string, unknown>).from === 'string' &&
    typeof (details as Record<string, unknown>).to === 'string'
  )
}

/**
 * ✅ 类型守卫：检查是否为 SwapOrderDetails
 * 根据 schema.ts:904-920，SwapOrderDetails 有 'offerer' 和 'swapOrderStatus' 字段
 */
function isSwapOrderDetails(
  details: ResolversParentTypes['ActivityDetails']
): details is ResolversParentTypes['SwapOrderDetails'] {
  return (
    typeof details === 'object' &&
    details !== null &&
    ('swapOrderStatus' in details || ('offerer' in details && 'hash' in details))
  )
}

/**
 * ✅ 类型守卫：检查是否为 OnRampTransactionDetails
 * 根据 schema.ts:787-792，OnRampTransactionDetails 有 'onRampTransfer' 字段
 */
function isOnRampTransactionDetails(
  details: ResolversParentTypes['ActivityDetails']
): details is ResolversParentTypes['OnRampTransactionDetails'] {
  return (
    typeof details === 'object' &&
    details !== null &&
    'onRampTransfer' in details &&
    typeof (details as Record<string, unknown>).onRampTransfer === 'object'
  )
}

/**
 * ✅ 类型守卫：检查是否为 OffRampTransactionDetails
 * 根据 schema.ts:755-760，OffRampTransactionDetails 有 'offRampTransfer' 字段
 */
function isOffRampTransactionDetails(
  details: ResolversParentTypes['ActivityDetails']
): details is ResolversParentTypes['OffRampTransactionDetails'] {
  return (
    typeof details === 'object' &&
    details !== null &&
    'offRampTransfer' in details &&
    typeof (details as Record<string, unknown>).offRampTransfer === 'object'
  )
}

/**
 * ✅ 将 TransactionType 映射到 ActivityType
 * 根据 schema.ts 定义，TransactionType 和 ActivityType 有部分重叠的值
 * 使用类型安全的映射，避免使用 any
 */
function mapTransactionTypeToActivityType(transactionType: TransactionType): ActivityType {
  // TransactionType 和 ActivityType 有相同的枚举值名称，可以直接映射
  const typeString = transactionType as string

  // 检查是否是有效的 ActivityType 值
  if (typeString in ActivityType) {
    return typeString as ActivityType
  }

  // 特殊映射：TransactionType 中的某些值需要映射到 ActivityType
  switch (transactionType) {
    case TransactionTypeEnum.Swap:
      return ActivityType.Swap
    case TransactionTypeEnum.Mint:
      return ActivityType.Mint
    case TransactionTypeEnum.Withdraw:
      return ActivityType.Send // Withdraw 映射到 Send
    case TransactionTypeEnum.Approve:
      return ActivityType.Approve
    case TransactionTypeEnum.Send:
      return ActivityType.Send
    case TransactionTypeEnum.Receive:
      return ActivityType.Receive
    case TransactionTypeEnum.OnRamp:
      return ActivityType.OnRamp
    case TransactionTypeEnum.OffRamp:
      return ActivityType.OffRamp
    default:
      // 如果无法映射，返回 Unknown
      return ActivityType.Unknown
  }
}

/**
 * ✅ 创建完整的 AssetActivity 对象
 * 根据 schema.ts 中的定义，确保所有必需字段都包含在内
 *
 * ✅ 优化：从父对象（details）中正确提取数据，不使用 any 类型
 * ✅ 使用类型守卫来区分不同的 ActivityDetails 类型
 * ✅ 从每个类型中正确提取字段（type, assetChanges, hash, addresses）
 *
 * Schema 定义 (server/src/graphql/schema.ts:384-394):
 *   type AssetActivity {
 *     id: ID!
 *     timestamp: Int!
 *     type: ActivityType! @deprecated(reason: "use type field in details")
 *     chain: Chain!
 *     transaction: Transaction! @deprecated(reason: "use fields from details")
 *     assetChanges: [AssetChange]! @deprecated(reason: "use assetChanges field in details")
 *     details: ActivityDetails!
 *     addresses: [String!]
 *   }
 *
 * @param eventData - 事件数据（可能来自 PubSub 或其他事件源）
 * @param chain - 链名称
 * @param timestamp - 时间戳（Unix 秒）
 * @returns 完整的 AssetActivity 对象，符合 GraphQL schema 定义
 */
function createAssetActivityFromEvent(
  eventData: {
    id?: string
    hash?: string
    details?: ResolversParentTypes['ActivityDetails']
    addresses?: string[]
    assetChanges?: ResolversParentTypes['AssetChange'][]
    [key: string]: unknown
  },
  chain: Chain,
  timestamp: number
): ResolversParentTypes['AssetActivity'] {
  // 生成唯一 ID
  const activityId = eventData.id || `activity:${chain}:${String(generateTimestamp('unix'))}`

  // ✅ 提取 details（必需字段），从父对象中获取
  const details = eventData.details
  if (!details || typeof details !== 'object') {
    throw new Error('AssetActivity requires valid details object')
  }

  // ✅ 从父对象（details）中提取 addresses
  const addresses: string[] = eventData.addresses || []

  // ✅ 从父对象（details）中提取 assetChanges（已弃用但必需）
  let assetChanges: ResolversParentTypes['AssetChange'][] = []

  // ✅ 从父对象（details）中提取 hash
  let transactionHash = eventData.hash || ''

  // ✅ 从父对象（details）中提取 activityType（已弃用但必需）
  let activityType: ActivityType = ActivityType.Unknown

  // ✅ 使用类型守卫从父对象中正确提取数据
  if (isTransactionDetails(details)) {
    // TransactionDetails (schema.ts:1056-1068)
    // 从父对象中提取 type 字段（TransactionType）
    if (details.type && typeof details.type === 'string') {
      activityType = mapTransactionTypeToActivityType(details.type as TransactionType)
    }

    // 从父对象中提取 assetChanges（过滤掉 undefined/null 值）
    if (details.assetChanges && Array.isArray(details.assetChanges)) {
      assetChanges = details.assetChanges.filter(
        (change): change is ResolversParentTypes['AssetChange'] => change !== null && change !== undefined
      )
    }

    // 从父对象中提取 hash
    if (details.hash && typeof details.hash === 'string') {
      transactionHash = details.hash
    }

    // 从父对象中提取 addresses（from 和 to）
    if (details.from && typeof details.from === 'string') {
      addresses.push(details.from)
    }
    if (details.to && typeof details.to === 'string') {
      addresses.push(details.to)
    }

    // 从 assetChanges 中提取地址
    for (const change of assetChanges) {
      if (change && typeof change === 'object') {
        if ('sender' in change && typeof change.sender === 'string') {
          addresses.push(change.sender)
        }
        if ('recipient' in change && typeof change.recipient === 'string') {
          addresses.push(change.recipient)
        }
      }
    }
  } else if (isSwapOrderDetails(details)) {
    // SwapOrderDetails (schema.ts:904-920)
    activityType = ActivityType.Swap

    // 从父对象中提取 hash
    if (details.hash && typeof details.hash === 'string') {
      transactionHash = details.hash
    }

    // 从父对象中提取 offerer 地址
    if (details.offerer && typeof details.offerer === 'string') {
      addresses.push(details.offerer)
    }
  } else if (isOnRampTransactionDetails(details)) {
    // OnRampTransactionDetails (schema.ts:787-792)
    activityType = ActivityType.OnRamp

    // 从父对象中提取 receiverAddress
    if (details.receiverAddress && typeof details.receiverAddress === 'string') {
      addresses.push(details.receiverAddress)
    }
  } else if (isOffRampTransactionDetails(details)) {
    // OffRampTransactionDetails (schema.ts:755-760)
    activityType = ActivityType.OffRamp

    // 从父对象中提取 senderAddress
    if (details.senderAddress && typeof details.senderAddress === 'string') {
      addresses.push(details.senderAddress)
    }
  }

  // 去重 addresses
  const uniqueAddresses = Array.from(new Set(addresses))

  // ✅ 创建 transaction 对象（已弃用但必需）
  // 从父对象中提取 hash，如果没有则使用空字符串
  const transaction: ResolversParentTypes['Transaction'] = {
    hash: transactionHash || '',
    __typename: GraphQLTypename.Transaction,
  } as ResolversParentTypes['Transaction']

  // ✅ 构建完整的 AssetActivity 对象，完全符合 schema 定义
  // ✅ 不使用 any，直接使用 ActivityType 枚举值
  const assetActivity: ResolversParentTypes['AssetActivity'] = {
    id: activityId,
    timestamp,
    type: activityType, // ✅ 直接使用 ActivityType，不使用 any
    chain,
    details,
    addresses: uniqueAddresses.length > 0 ? uniqueAddresses : undefined,
    assetChanges, // 已弃用但必需，从父对象中提取
    transaction, // 已弃用但必需，从父对象中提取 hash
    __typename: GraphQLTypename.AssetActivity,
  }

  return assetActivity
}

/** Metadata for a subscription (schema: SubscriptionType; lastSeen for heartbeat) */
export interface SubscriptionMeta {
  type: string
  lastSeen: number
}

/**
 * Subscription manager for tracking active subscriptions and lastSeen (heartbeat).
 * Aligns with schema: heartbeat(subscriptionId, type): Status!, unsubscribe(subscriptionId, type): Status!
 * In a production environment, this should be replaced with a proper PubSub implementation
 */
export class SubscriptionManager {
  private subscriptions: Map<string, Set<string>> = new Map()
  private subscriptionMeta: Map<string, SubscriptionMeta> = new Map()

  /**
   * Subscribe to asset activity for given addresses.
   * Registers subscription with type ASSET_ACTIVITY and lastSeen for heartbeat.
   */
  subscribe(subscriptionId: string, addresses: string[]): void {
    const now = getCurrentUnixTimestamp()
    for (const address of addresses) {
      if (!this.subscriptions.has(address)) {
        this.subscriptions.set(address, new Set())
      }
      this.subscriptions.get(address)!.add(subscriptionId)
    }
    this.subscriptionMeta.set(subscriptionId, { type: SubscriptionTypeEnum.AssetActivity, lastSeen: now })
    getLogger().debug('SubscriptionManager: Subscription added', {
      subscriptionId,
      addresses,
      totalSubscriptions: this.subscriptions.size,
    })
  }

  /**
   * Unsubscribe from asset activity (remove from active subscriptions).
   * Used by Subscription resolver on stream end and by Mutation.unsubscribe.
   */
  unsubscribe(subscriptionId: string): void {
    for (const [address, subscriptionIds] of this.subscriptions.entries()) {
      subscriptionIds.delete(subscriptionId)
      if (subscriptionIds.size === 0) {
        this.subscriptions.delete(address)
      }
    }
    this.subscriptionMeta.delete(subscriptionId)
    getLogger().debug('SubscriptionManager: Subscription removed', {
      subscriptionId,
      remainingSubscriptions: this.subscriptions.size,
    })
  }

  /**
   * Update lastSeen timestamp for a subscription (heartbeat).
   * Schema: heartbeat(subscriptionId: ID!, type: SubscriptionType!): Status!
   * @returns true if subscription exists and type matches, false otherwise
   */
  updateLastSeen(subscriptionId: string, type: string): boolean {
    if (type !== SubscriptionTypeEnum.AssetActivity) return false
    const meta = this.subscriptionMeta.get(subscriptionId)
    if (!meta) return false
    meta.lastSeen = getCurrentUnixTimestamp()
    getLogger().debug('SubscriptionManager: Heartbeat updated lastSeen', { subscriptionId, type, lastSeen: meta.lastSeen })
    return true
  }

  /**
   * Check if a subscription is active for an address
   */
  isSubscribed(subscriptionId: string, address: string): boolean {
    return this.subscriptions.get(address)?.has(subscriptionId) ?? false
  }

  /**
   * Get all subscription IDs for an address
   */
  getSubscriptionsForAddress(address: string): Set<string> {
    return this.subscriptions.get(address) ?? new Set()
  }

  /** Get subscription meta (for tests or admin); undefined if not found */
  getMeta(subscriptionId: string): SubscriptionMeta | undefined {
    return this.subscriptionMeta.get(subscriptionId)
  }
}

// Global subscription manager instance (used by Subscription and Mutation resolvers)
const subscriptionManager = new SubscriptionManager()

/** Get the shared subscription manager for heartbeat/unsubscribe (MutationResolver) */
export function getSubscriptionManager(): SubscriptionManager {
  return subscriptionManager
}

export const SubscriptionResolvers = {
  Subscription: {
    /**
     * Resolve Subscription.onAssetActivity field
     * Subscribes to asset activity events for given addresses
     * Schema: onAssetActivity(subscriptionId: ID!, addresses: [String!]!): AssetActivity
     *
     * 与 QueryResolver 一致：使用 extractFieldArguments(info) 取参，与 resolveFieldCache 缓存键对齐。
     *
     * @param _parent - Subscription root (always null for root subscriptions)
     * @param args - Arguments containing subscriptionId and addresses
     * @param graphQLContext - GraphQL context (cacheDataSource, requestId, etc.)
     * @param info - GraphQLResolveInfo for extractFieldArguments
     * @returns AsyncGenerator that yields AssetActivity objects
     *
     * Note: This is a basic implementation. In production, you should use a proper
     * PubSub implementation (e.g., graphql-subscriptions with Redis) for real-time
     * event streaming.
     *
     * Must use { subscribe, resolve }: @graphql-tools/schema assigns bare functions to
     * `resolve` only; graphql's executeSubscription reads `fieldDef.subscribe` first.
     */
    onAssetActivity: {
      subscribe: async function* (
      _parent: ResolversParentTypes['Subscription'] | null | undefined,
      args: SubscriptionOnAssetActivityArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo
    ): AsyncGenerator<Maybe<ResolversParentTypes['AssetActivity']>, void, unknown> {
      const argsFromInfo = (info ? extractFieldArguments(info, 'onAssetActivity') : null) ?? {}
      const params = { ...args, ...argsFromInfo } as SubscriptionOnAssetActivityArgs
      const { subscriptionId, addresses } = params

      const context = createErrorContext('Subscription.onAssetActivity', {
        subscriptionId,
        addresses,
        requestId: graphQLContext.requestId,
        cacheKey:
          info && graphQLContext.cacheDataSource
            ? getResolvedFieldCacheKey(info, graphQLContext.cacheDataSource, _parent)
            : undefined,
      })

      try {
        // Validate subscriptionId
        if (!subscriptionId || typeof subscriptionId !== 'string') {
          getLogger().error('Subscription.onAssetActivity: Invalid subscriptionId', context)
          return
        }

        // Validate addresses
        if (!addresses || !Array.isArray(addresses) || addresses.length === 0) {
          getLogger().error('Subscription.onAssetActivity: Invalid addresses', context)
          return
        }

        // Validate all addresses are strings
        const invalidAddresses = addresses.filter((addr) => typeof addr !== 'string' || addr.trim() === '')
        if (invalidAddresses.length > 0) {
          getLogger().error('Subscription.onAssetActivity: Invalid address format', {
            ...context,
            invalidAddresses,
          })
          return
        }

        // Register subscription
        subscriptionManager.subscribe(subscriptionId, addresses)

        getLogger().debug('Subscription.onAssetActivity: Subscription started', context)

        // ✅ 优先读取缓存：若 resolveFieldCache 已注册该字段且缓存有数据，先 yield 缓存内容
        if (info && graphQLContext.cacheDataSource && hasResolvedFieldCacheKey(info)) {
          const { isAssetActivityWithValidDetails } = await import('../services/assetActivityService.js')
          const cached = getCachedForResolvedField<ResolversParentTypes['AssetActivity'] | ResolversParentTypes['AssetActivity'][]>(
            info,
            graphQLContext.cacheDataSource,
            _parent
          )
          if (cached) {
            const activities = Array.isArray(cached) ? cached : [cached]
            for (const activity of activities) {
              if (
                activity &&
                typeof activity === 'object' &&
                'id' in activity &&
                isAssetActivityWithValidDetails(activity as ResolversParentTypes['AssetActivity'])
              ) {
                yield activity as ResolversParentTypes['AssetActivity']
              }
            }
          }
        }

        // ✅ 实际实现：从本地数据源获取交易数据并转换为 AssetActivity 事件流
        // 使用 createAssetActivityFromEvent 函数创建完整的 AssetActivity 对象
        try {
          // ✅ 从本地数据源获取交易数据（作为事件源）
          const { getLocalTransactionsByChain } = await import('../services/localDataService.js')
          const { convertPoolTransactionToAssetActivity } = await import('../services/assetActivityService.js')
          const { ProtocolVersion, PoolTransactionType } = await import('../../types/graphql.js')

          // 获取所有链的交易数据（支持多链订阅）
          const allChains: Chain[] = [Chain.Ethereum, Chain.Polygon, Chain.Arbitrum, Chain.Optimism, Chain.Base]
          const normalizedAddresses = addresses.map(addr => addr.toLowerCase())

          // ✅ 从本地数据源获取交易并转换为 AssetActivity
          // 遍历所有链，查找匹配订阅地址的交易
          for (const chain of allChains) {
            try {
              // 获取该链的所有交易（getLocalTransactionsByChain 返回数组，不是 Promise）
              const allLocalTransactions = getLocalTransactionsByChain(chain)

              // 合并所有交易并按时间戳排序（最新的在前）
              const allTransactions = allLocalTransactions
                .sort((a, b) => {
                  // timestamp 可能是 number 或 string，统一转换为 number（Unix 秒）
                  const getTimestamp = (ts: number | string | undefined): number => {
                    if (typeof ts === 'number') {
                      return ts
                    } else if (typeof ts === 'string') {
                      return Math.floor(new Date(ts).getTime() / 1000)
                    }
                    return 0
                  }
                  const tsA = getTimestamp(a.timestamp)
                  const tsB = getTimestamp(b.timestamp)
                  return tsB - tsA
                })
                .slice(0, 50) // 限制每个链最多 50 条交易

              // ✅ 将交易转换为 AssetActivity 并过滤匹配的地址
              for (const tx of allTransactions) {
                // 检查交易是否与订阅的地址匹配
                const txAccount = (tx.account as string | undefined)?.toLowerCase() || ''
                const txToken0 = (tx.token0 as { address?: string } | undefined)?.address?.toLowerCase() || ''
                const txToken1 = (tx.token1 as { address?: string } | undefined)?.address?.toLowerCase() || ''

                const matches = normalizedAddresses.some(addr =>
                  txAccount === addr || txToken0 === addr || txToken1 === addr
                )

                if (matches) {
                  // ✅ 使用 assetActivityService 将 PoolTransaction 转换为 AssetActivity

                  // 跳过没有 token0 或 token1 的交易
                  if (!tx.token0 || !tx.token1) {
                    continue
                  }

                  // 处理 timestamp：可能是 number 或 string
                  let timestamp: number
                  if (typeof tx.timestamp === 'number') {
                    timestamp = tx.timestamp
                  } else if (typeof tx.timestamp === 'string') {
                    timestamp = Math.floor(new Date(tx.timestamp).getTime() / 1000)
                  } else {
                    timestamp = getCurrentUnixTimestamp()
                  }

                  // 确定协议版本
                  let protocolVersion: typeof ProtocolVersion.V3
                  if (tx.protocolVersion === 'V2') {
                    protocolVersion = ProtocolVersion.V2 as typeof ProtocolVersion.V3
                  } else if (tx.protocolVersion === 'V4') {
                    protocolVersion = ProtocolVersion.V4 as typeof ProtocolVersion.V3
                  } else {
                    protocolVersion = ProtocolVersion.V3
                  }

                  // 构建 token0 和 token1，确保包含 chain 字段和必需的 id 字段（Token 类型需要）
                  const token0Data = tx.token0 as { id?: string; address?: string; symbol?: string; name?: string; decimals?: number }
                  const token1Data = tx.token1 as { id?: string; address?: string; symbol?: string; name?: string; decimals?: number }

                  // 生成 token ID（如果不存在）
                  const token0Id = token0Data.id || `${chain}:${token0Data.address || ''}`
                  const token1Id = token1Data.id || `${chain}:${token1Data.address || ''}`

                  const poolTransaction = {
                    id: (tx.id as string) || '',
                    chain: chain,
                    hash: (tx.hash as string) || '',
                    timestamp: timestamp,
                    account: (tx.account as string) || '',
                    type: (tx.type as typeof PoolTransactionType.Swap) || PoolTransactionType.Swap,
                    protocolVersion: protocolVersion,
                    token0: {
                      id: token0Id,
                      chain: chain,
                      address: token0Data.address || '',
                      symbol: token0Data.symbol,
                      name: token0Data.name,
                      decimals: token0Data.decimals,
                    },
                    token1: {
                      id: token1Id,
                      chain: chain,
                      address: token1Data.address || '',
                      symbol: token1Data.symbol,
                      name: token1Data.name,
                      decimals: token1Data.decimals,
                    },
                    token0Quantity: (tx.token0Quantity as string) || '0',
                    token1Quantity: (tx.token1Quantity as string) || '0',
                    usdValue: tx.usdValue ? {
                      id: `usdValue-${(tx.usdValue as { value: number; currency: Currency }).value}-${(tx.usdValue as { value: number; currency: Currency }).currency}`,
                      value: (tx.usdValue as { value: number; currency: Currency }).value,
                      currency: (tx.usdValue as { value: number; currency: Currency }).currency || CurrencyEnum.Usd,
                      __typename: GraphQLTypename.Amount as 'Amount',
                    } : {
                      id: `usdValue-0-USD`,
                      value: 0,
                      currency: CurrencyEnum.Usd,
                      __typename: GraphQLTypename.Amount as 'Amount',
                    },
                  }

                  const assetActivity = convertPoolTransactionToAssetActivity(poolTransaction)

                  if (assetActivity) {
                    // ✅ 使用 createAssetActivityFromEvent 确保数据完整性和类型安全
                    // 从已转换的 AssetActivity 中提取数据，使用 createAssetActivityFromEvent 重新构建
                    try {
                      // 过滤掉 undefined/null 值
                      const filteredAssetChanges = (assetActivity.assetChanges || []).filter(
                        (change): change is ResolversParentTypes['AssetChange'] =>
                          change !== null && change !== undefined
                      )

                      const eventData = {
                        id: assetActivity.id,
                        hash: assetActivity.transaction?.hash || '',
                        details: assetActivity.details,
                        addresses: assetActivity.addresses || [],
                        assetChanges: filteredAssetChanges,
                      }

                      // ✅ 使用 createAssetActivityFromEvent 创建完整的 AssetActivity 对象
                      const validatedAssetActivity = createAssetActivityFromEvent(
                        eventData,
                        assetActivity.chain,
                        assetActivity.timestamp
                      )

                      yield validatedAssetActivity

                      getLogger().debug('Subscription.onAssetActivity: Yielded asset activity', {
                        ...context,
                        activityId: validatedAssetActivity.id,
                        chain: validatedAssetActivity.chain,
                      })
                    } catch (error) {
                      // 如果 createAssetActivityFromEvent 失败，使用原始 assetActivity
                      getLogger().debug('Subscription.onAssetActivity: Using fallback assetActivity', {
                        ...context,
                        error: error instanceof Error ? error.message : String(error),
                      })
                      yield assetActivity
                    }
                  }
                }
              }
            } catch (chainError) {
              getLogger().debug(`Subscription.onAssetActivity: Error processing chain ${chain}`, {
                ...context,
                chain,
                error: chainError instanceof Error ? chainError.message : String(chainError),
              })
            }
          }

          // ✅ 订阅保持活跃，等待新事件
          // 在实际 PubSub 实现中，这里会持续监听新事件
          // 当前实现基于本地数据源，只返回历史数据
          getLogger().debug('Subscription.onAssetActivity: Completed initial event stream', context)
        } finally {
          // Cleanup when subscription ends
          subscriptionManager.unsubscribe(subscriptionId)
          getLogger().debug('Subscription.onAssetActivity: Subscription ended', context)
        }
      } catch (error) {
        getLogger().error('Subscription.onAssetActivity: Error in subscription', {
          ...context,
          error: error instanceof Error ? error.message : String(error),
        })
        subscriptionManager.unsubscribe(subscriptionId)
      }
    },
      resolve: (payload: Maybe<ResolversParentTypes['AssetActivity']>) => payload,
    },
  },
}

// Export subscription manager for use in other parts of the application
export { subscriptionManager }

