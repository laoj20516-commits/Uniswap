/**
 * Mutation Resolver
 *
 * Resolves Mutation type as defined in schema.ts:
 *   type Mutation {
 *     assetActivity(input: AssetActivityInput!): AssetActivity!
 *     heartbeat(subscriptionId: ID!, type: SubscriptionType!): Status!
 *     unsubscribe(subscriptionId: ID!, type: SubscriptionType!): Status!
 *   }
 *
 * Uses parent (Mutation root), extractFieldArguments and extractFieldsFromInfo so that
 * parameters and return shape align with the actual query (与查询参数一致、类型匹配).
 */

import type { GraphQLResolveInfo } from 'graphql'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Chain } from '../../types/chain.js'
import type { SubscriptionType } from '../../types/graphql.js'
import type {
  MutationAssetActivityArgs,
  MutationHeartbeatArgs,
  MutationUnsubscribeArgs,
} from '../../types/graphql.queries.js'
import { SubscriptionType as SubscriptionTypeEnum, GraphQLTypename, ActivityType } from '../../types/graphql.js'
import { StatusResolvers } from './StatusResolver.js'
import { getSubscriptionManager } from './SubscriptionResolver.js'
import { getLogger } from '../../utils/logger.js'
import { generateTimestamp, getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { extractFieldsFromInfo, extractFieldArguments } from '../utils/extractFieldsFromInfo.js'
import { getResolvedFieldCacheKey } from '../utils/resolveFieldCache.js'
import type { GraphQLContext } from '../server.js'

/**
 * Helper function to create error context for logging
 */
function createErrorContext(operation: string, params: Record<string, unknown>): Record<string, unknown> {
  return {
    operation,
    ...params,
    timestamp: new Date(generateTimestamp('iso') as string),
  }
}

/**
 * Helper function to log error with full context
 */
function logErrorWithContext(
  operation: string,
  error: unknown,
  context: Record<string, unknown>
): void {
  if (error instanceof Error) {
    getLogger().error(`${operation}: ${error.message}`, {
      ...context,
      error: error.message,
      stack: error.stack,
      timestamp: generateTimestamp('iso'),
    })
  } else {
    getLogger().error(`${operation}: Unknown error`, {
      ...context,
      error: String(error),
      timestamp: generateTimestamp('iso'),
    })
  }
}

/**
 * Get mutation field context from info: query-aligned args and requested child fields.
 * Aligns resolver with extractFieldsFromInfo / extractFieldArguments (与 resolveFieldCache 一致).
 */
function getMutationFieldContext(
  info: GraphQLResolveInfo | undefined,
  fieldName: string
): {
  fieldArgsFromQuery: Record<string, unknown> | null
  requestedChildFields: string[]
} {
  if (!info) {
    return { fieldArgsFromQuery: null, requestedChildFields: [] }
  }
  const fields = extractFieldsFromInfo(info)
  const fieldArgsFromQuery = extractFieldArguments(info, fieldName)
  const requestedChildFields = [
    ...new Set(
      fields
        .filter((f) => f.path[0] === fieldName && f.path.length > 1)
        .map((f) => f.path[1])
        .filter(Boolean)
    ),
  ] as string[]
  return { fieldArgsFromQuery, requestedChildFields }
}

/** 将 details 提取的 activityType 字符串映射到 ActivityType 枚举（类型安全，避免 any） */
function mapDetailsToActivityType(activityTypeStr: string): ActivityType {
  const upper = activityTypeStr.toUpperCase()
  const mapping: Record<string, ActivityType> = {
    SWAP: ActivityType.Swap,
    ON_RAMP: ActivityType.OnRamp,
    OFF_RAMP: ActivityType.OffRamp,
    APPROVE: ActivityType.Approve,
    MINT: ActivityType.Mint,
    SEND: ActivityType.Send,
    RECEIVE: ActivityType.Receive,
    UNKNOWN: ActivityType.Unknown,
  }
  return mapping[upper] ?? ActivityType.Unknown
}

/** Merge args with query document args (query 优先，与 QueryResolver getMergedQueryParams 一致) */
function getMergedMutationArgs<T extends Record<string, unknown>>(
  args: T,
  fieldArgsFromQuery: Record<string, unknown> | null
): T {
  const fromQuery = fieldArgsFromQuery ?? {}
  return { ...args, ...fromQuery } as T
}

export const MutationResolvers = {
  Mutation: {
    /**
     * Resolve Mutation.assetActivity field
     * Creates a new AssetActivity from input. Uses parent (Mutation root), context, and info
     * so parameters align with the query (extractFieldArguments) and return type matches requested fields.
     * Schema: assetActivity(input: AssetActivityInput!): AssetActivity!
     */
    assetActivity: async (
      parent: ResolversParentTypes['Mutation'] | null,
      args: MutationAssetActivityArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo
    ): Promise<ResolversParentTypes['AssetActivity']> => {
      const { fieldArgsFromQuery, requestedChildFields } = getMutationFieldContext(info, 'assetActivity')
      const mergedArgs = getMergedMutationArgs(args, fieldArgsFromQuery)
      const input = mergedArgs.input
      const chain: Chain = input.chain
      const requestContext = createErrorContext('Mutation.assetActivity', {
        requestId: graphQLContext.requestId,
        timestamp: input.timestamp,
        chain,
        randomString: Math.random().toString(36).substring(2, 9),
        hasParent: parent != null,
        requestedAssetActivityFields: requestedChildFields.length ? requestedChildFields : undefined,
        cacheKey:
          info && graphQLContext.cacheDataSource
            ? getResolvedFieldCacheKey(info, graphQLContext.cacheDataSource, parent)
            : undefined,
      })

      try {
        // Validate timestamp
        if (!input.timestamp || typeof input.timestamp !== 'number' || input.timestamp <= 0) {
          throw new Error('Invalid timestamp: must be a positive integer')
        }

        // Validate chain
        if (!chain) {
          throw new Error('Invalid chain: chain is required')
        }

        // Validate details
        if (!input.details) {
          throw new Error('Invalid details: ActivityDetailsInput is required')
        }

        // Create AssetActivity from input
        // Generate unique ID based on timestamp, chain, and details
        const activityId = `activity_${chain}_${input.timestamp}_${getCurrentTimestamp()}`

        // Extract addresses from details
        const addresses: string[] = []

        // Handle different ActivityDetails types
        // ActivityDetails is a union: TransactionDetails | SwapOrderDetails | OnRampTransactionDetails | OffRampTransactionDetails
        const details = input.details as ResolversParentTypes['ActivityDetails']

        // TransactionDetails: has 'from' and 'to'
        if ('from' in details && 'to' in details) {
          const txDetails = details as ResolversParentTypes['TransactionDetails']
          if (txDetails.from) addresses.push(txDetails.from)
          if (txDetails.to) addresses.push(txDetails.to)
          if (txDetails.assetChanges && Array.isArray(txDetails.assetChanges)) {
            for (const change of txDetails.assetChanges) {
              if (change && typeof change === 'object') {
                if ('sender' in change && change.sender) addresses.push(change.sender as string)
                if ('recipient' in change && change.recipient) addresses.push(change.recipient as string)
              }
            }
          }
        }
        // SwapOrderDetails: has 'offerer' (and typically 'swapOrderStatus' / 'encodedOrder')
        else if ('offerer' in details && typeof (details as ResolversParentTypes['SwapOrderDetails']).offerer === 'string') {
          const swapDetails = details as ResolversParentTypes['SwapOrderDetails']
          if (swapDetails.offerer) addresses.push(swapDetails.offerer)
        }
        // OnRampTransactionDetails: has 'receiverAddress'
        else if ('receiverAddress' in details && typeof (details as ResolversParentTypes['OnRampTransactionDetails']).receiverAddress === 'string') {
          const rampDetails = details as ResolversParentTypes['OnRampTransactionDetails']
          if (rampDetails.receiverAddress) addresses.push(rampDetails.receiverAddress)
        }
        // OffRampTransactionDetails: has 'senderAddress'
        else if ('senderAddress' in details && typeof (details as ResolversParentTypes['OffRampTransactionDetails']).senderAddress === 'string') {
          const rampDetails = details as ResolversParentTypes['OffRampTransactionDetails']
          if (rampDetails.senderAddress) addresses.push(rampDetails.senderAddress)
        }

        // Remove duplicates
        const uniqueAddresses = Array.from(new Set(addresses))

        // Determine activity type from details (map to ActivityType enum)
        let activityTypeStr: string = 'UNKNOWN'
        if ('type' in details && details.type) {
          activityTypeStr = String(details.type)
        } else if ('status' in details) {
          activityTypeStr = 'SWAP'
        } else if ('serviceProvider' in details && 'sourceCurrency' in details) {
          activityTypeStr = 'ON_RAMP'
        } else if ('serviceProvider' in details && 'destinationCurrency' in details) {
          activityTypeStr = 'OFF_RAMP'
        }
        const activityType = mapDetailsToActivityType(activityTypeStr)

        // Create transaction object if hash is available
        // AssetActivity.transaction is optional (Maybe<Transaction>)
        let transaction: ResolversParentTypes['Transaction'] | null | undefined = undefined
        if ('hash' in details && details.hash && typeof details.hash === 'string') {
          transaction = {
            hash: details.hash,
            __typename: GraphQLTypename.Transaction,
          } as ResolversParentTypes['Transaction']
        }

        // Extract assetChanges from TransactionDetails if available
        let assetChanges: ResolversParentTypes['AssetChange'][] = []
        if ('assetChanges' in details && Array.isArray(details.assetChanges)) {
          assetChanges = details.assetChanges as ResolversParentTypes['AssetChange'][]
        }

        // Build assetActivity object
        // Note: transaction and assetChanges are deprecated but still required in schema
        const assetActivity: ResolversParentTypes['AssetActivity'] = {
          id: activityId,
          timestamp: input.timestamp,
          type: activityType,
          chain,
          details: details,
          addresses: uniqueAddresses,
          assetChanges: assetChanges, // Deprecated but required
          transaction: transaction || {
            hash: 'hash' in details && details.hash ? (details.hash as string) : '',
            __typename: GraphQLTypename.Transaction,
          } as ResolversParentTypes['Transaction'], // Deprecated but required
          __typename: GraphQLTypename.AssetActivity,
        }

        getLogger().debug('Mutation.assetActivity: Created asset activity', {
          ...requestContext,
          activityId,
          timestamp: generateTimestamp('iso'),
          randomString: Math.random().toString(36).substring(2, 9),
        })

        return assetActivity
      } catch (error) {
        logErrorWithContext('Mutation.assetActivity', error, requestContext)
        throw error
      }
    },

    /**
     * Resolve Mutation.heartbeat field. Uses parent (Mutation root) and info for query-aligned args.
     * Schema: heartbeat(subscriptionId: ID!, type: SubscriptionType!): Status!
     */
    heartbeat: async (
      parent: ResolversParentTypes['Mutation'] | null,
      args: MutationHeartbeatArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo
    ): Promise<ResolversParentTypes['Status']> => {
      const { fieldArgsFromQuery } = getMutationFieldContext(info, 'heartbeat')
      const merged = getMergedMutationArgs(args, fieldArgsFromQuery)
      const { subscriptionId, type } = merged
      const subscriptionType: SubscriptionType = type
      const requestContext = createErrorContext('Mutation.heartbeat', {
        requestId: graphQLContext.requestId,
        subscriptionId,
        type,
        timestamp: generateTimestamp('iso'),
        randomString: Math.random().toString(36).substring(2, 9),
        hasParent: parent != null,
        cacheKey:
          info && graphQLContext.cacheDataSource
            ? getResolvedFieldCacheKey(info, graphQLContext.cacheDataSource, parent)
            : undefined,
      })

      try {
        // Validate subscriptionId
        if (!subscriptionId || typeof subscriptionId !== 'string') {
          throw new Error('Invalid subscriptionId: must be a non-empty string')
        }

        // Validate type
        if (!subscriptionType || subscriptionType !== SubscriptionTypeEnum.AssetActivity) {
          throw new Error(`Invalid subscription type: must be ${SubscriptionTypeEnum.AssetActivity}`)
        }

        // Update subscription lastSeen timestamp (heartbeat)
        const manager = getSubscriptionManager()
        const updated = manager.updateLastSeen(subscriptionId, subscriptionType)
        getLogger().debug('Mutation.heartbeat: Heartbeat received', {
          ...requestContext,
          updated,
          timestamp: generateTimestamp('iso'),
          randomString: Math.random().toString(36).substring(2, 9),
        })

        const status: ResolversParentTypes['Status'] = {
          success: updated,
        }
        return {
          success: StatusResolvers.Status.success(status, undefined, graphQLContext, undefined),
        } as ResolversParentTypes['Status']
      } catch (error) {
        logErrorWithContext('Mutation.heartbeat', error, requestContext)
        const failureStatus: ResolversParentTypes['Status'] = { success: false }
        return {
          success: StatusResolvers.Status.success(failureStatus, undefined, graphQLContext, undefined),
        } as ResolversParentTypes['Status']
      }
    },

    /**
     * Resolve Mutation.unsubscribe field. Uses parent (Mutation root) and info for query-aligned args.
     * Schema: unsubscribe(subscriptionId: ID!, type: SubscriptionType!): Status!
     */
    unsubscribe: async (
      parent: ResolversParentTypes['Mutation'] | null,
      args: MutationUnsubscribeArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo
    ): Promise<ResolversParentTypes['Status']> => {
      const { fieldArgsFromQuery } = getMutationFieldContext(info, 'unsubscribe')
      const merged = getMergedMutationArgs(args, fieldArgsFromQuery)
      const { subscriptionId, type } = merged
      const subscriptionType: SubscriptionType = type
      const requestContext = createErrorContext('Mutation.unsubscribe', {
        requestId: graphQLContext.requestId,
        subscriptionId,
        type,
        timestamp: generateTimestamp('iso'),
        randomString: Math.random().toString(36).substring(2, 9),
        hasParent: parent != null,
        cacheKey:
          info && graphQLContext.cacheDataSource
            ? getResolvedFieldCacheKey(info, graphQLContext.cacheDataSource, parent)
            : undefined,
      })

      try {
        // Validate subscriptionId
        if (!subscriptionId || typeof subscriptionId !== 'string') {
          throw new Error('Invalid subscriptionId: must be a non-empty string')
        }

        // Validate type
        if (!subscriptionType || subscriptionType !== SubscriptionTypeEnum.AssetActivity) {
          throw new Error(`Invalid subscription type: must be ${SubscriptionTypeEnum.AssetActivity}`)
        }

        // Remove subscription from active subscriptions (same store as Subscription.onAssetActivity)
        const manager = getSubscriptionManager()
        const hadMeta = manager.getMeta(subscriptionId) != null
        manager.unsubscribe(subscriptionId)
        getLogger().debug('Mutation.unsubscribe: Unsubscribe requested', {
          ...requestContext,
          hadSubscription: hadMeta,
          timestamp: generateTimestamp('iso'),
          randomString: Math.random().toString(36).substring(2, 9),
        })

        const status: ResolversParentTypes['Status'] = {
          success: true,
        }
        return {
          success: StatusResolvers.Status.success(status, undefined, graphQLContext, undefined),
        } as ResolversParentTypes['Status']
      } catch (error) {
        logErrorWithContext('Mutation.unsubscribe', error, requestContext)
        const failureStatus: ResolversParentTypes['Status'] = { success: false }
        return {
          success: StatusResolvers.Status.success(failureStatus, undefined, graphQLContext, undefined),
        } as ResolversParentTypes['Status']
      }
    },
  },
}


