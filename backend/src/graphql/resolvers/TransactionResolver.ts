/**
 * Transaction Resolver
 *
 * Resolves Transaction type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * Transaction parent type
 * Based on schema: Transaction has hash, blockNumber, from, to, nonce, gasLimit, maxFeePerGas, status
 * Note: chain is not in schema but may be available from context or parent chain
 */
export interface TransactionParent {
  id?: string
  hash?: string
  blockNumber?: number
  from?: string
  to?: string
  nonce?: number
  gasLimit?: number
  maxFeePerGas?: number
  status?: string
  chain?: string // May be available from context, not in schema
  [key: string]: unknown
}

/**
 * Generate ID for Transaction
 * Format: "transaction:{hash}" or "transaction:{blockNumber}:{from}:{to}" if hash not available
 * Based on schema: Transaction has hash (required), blockNumber, from, to
 *
 * @param parent - Transaction parent object
 * @returns Generated ID string
 */
function generateTransactionId(parent: TransactionParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `transaction:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from hash (required field in schema, most reliable identifier)
  if ('hash' in parent && typeof parent.hash === 'string' && parent.hash) {
    const hash = parent.hash.toLowerCase()
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    // Include chain if available (from context), otherwise just use hash
    const chain = parent.chain || ''
    return chain ? `transaction:${chain}:${hash}:${timestamp}:${randomString}` : `transaction:${hash}:${timestamp}:${randomString}`
  }

  // Generate from blockNumber and from/to (fallback if hash not available)
  if ('blockNumber' in parent && typeof parent.blockNumber === 'number') {
    const blockNumber = parent.blockNumber
    const from = parent.from || 'unknown'
    const to = parent.to || 'unknown'
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `transaction:${blockNumber}:${from}:${to}:${timestamp}:${randomString}`
  }

  // Fallback: generate unique ID
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `transaction:${timestamp}:${randomString}`
}

export const TransactionResolvers = {
  Transaction: {
    id: (parent: ResolversParentTypes['Transaction']) =>
      generateTransactionId(parent as TransactionParent),
  },
}

