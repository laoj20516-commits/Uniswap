/**
 * Pool Transaction Resolver
 *
 * Resolves PoolTransaction type with id resolver
 * PoolTransaction represents a pool transaction (swap, mint, burn)
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * PoolTransaction parent type
 * Can be from PoolTransactionDataSource or already transformed object
 */
export interface PoolTransactionParent {
  id?: string
  hash?: string
  chain?: string
  protocolVersion?: string
  timestamp?: number
  account?: string
  token0?: { id?: string; address?: string }
  token1?: { id?: string; address?: string }
  [key: string]: unknown
}

/**
 * Generate ID for PoolTransaction
 * Format: "poolTx:{chain}:{hash}:{protocolVersion}" or "{hash}" if available
 *
 * @param parent - PoolTransaction parent object
 * @returns Generated ID string
 */
export function generatePoolTransactionId(parent: PoolTransactionParent | undefined | null, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PoolTransaction']['id'] {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `poolTx:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from hash (most reliable identifier)
  if ('hash' in parent && typeof parent.hash === 'string' && parent.hash) {
    const hash = parent.hash.toLowerCase()
    const chain = parent.chain || 'unknown'
    const protocolVersion = parent.protocolVersion || 'unknown'
    return `poolTx:${chain}:${hash}:${protocolVersion}`
  }

  // Generate from account and tokens (canonical token order so same pool gives same id)
  if ('account' in parent && typeof parent.account === 'string' && parent.account) {
    const account = parent.account.toLowerCase()
    const token0Id = (parent.token0?.id || parent.token0?.address || 'unknown').toString().toLowerCase()
    const token1Id = (parent.token1?.id || parent.token1?.address || 'unknown').toString().toLowerCase()
    const [t0, t1] = token0Id < token1Id ? [token0Id, token1Id] : [token1Id, token0Id]
    const timestamp = parent.timestamp !== undefined && parent.timestamp !== null
      ? (typeof parent.timestamp === 'number' ? parent.timestamp : parseInt(String(parent.timestamp), 10))
      : Number(generateTimestamp('unix'))
    return `poolTx:${account}:${t0}:${t1}:${timestamp}`
  }

  // Fallback: generate unique ID
  return `poolTx:${String(generateTimestamp('unix'))}`
}

export const PoolTransactionResolvers = {
  PoolTransaction: {
    id: (parent: ResolversParentTypes['PoolTransaction'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PoolTransaction']['id'] =>
      generatePoolTransactionId(parent as PoolTransactionParent, _args, _graphQLContext, _info),
  },
}

