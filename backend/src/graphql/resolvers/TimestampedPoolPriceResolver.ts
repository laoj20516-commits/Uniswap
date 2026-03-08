/**
 * Timestamped Pool Price Resolver
 *
 * Resolves TimestampedPoolPrice type with id resolver
 * TimestampedPoolPrice represents a pool price at a specific timestamp
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * TimestampedPoolPrice parent type
 */
export interface TimestampedPoolPriceParent {
  id?: string
  timestamp?: number
  token0Price?: number
  token1Price?: number
  poolId?: string
  [key: string]: unknown
}

/**
 * Generate ID for TimestampedPoolPrice
 * Format: "poolPrice:{poolId}:{timestamp}" or "{poolId}:{timestamp}"
 *
 * @param parent - TimestampedPoolPrice parent object
 * @returns Generated ID string
 */
function generateTimestampedPoolPriceId(parent: TimestampedPoolPriceParent | undefined | null, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['TimestampedPoolPrice']['id'] {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `poolPrice:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from poolId and timestamp
  const poolId = parent.poolId || 'unknown'
  const timestamp = parent.timestamp !== undefined && parent.timestamp !== null
    ? (typeof parent.timestamp === 'number' ? parent.timestamp : parseInt(String(parent.timestamp), 10))
    : Number(generateTimestamp('unix'))

  if (!isNaN(timestamp)) {
    return `poolPrice:${poolId}:${timestamp}`
  }

  // Fallback: generate unique ID
  return `poolPrice:${String(generateTimestamp('unix'))}`
}

export const TimestampedPoolPriceResolvers = {
  TimestampedPoolPrice: {
    id: (parent: ResolversParentTypes['TimestampedPoolPrice'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo) =>
      generateTimestampedPoolPriceId(parent as TimestampedPoolPriceParent, _args, _graphQLContext, _info),
  },
}

