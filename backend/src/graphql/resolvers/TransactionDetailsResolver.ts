/**
 * Transaction Details Resolver
 *
 * Resolves TransactionDetails type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'

/**
 * TransactionDetails parent type
 */
export interface TransactionDetailsParent {
  id?: string
  hash?: string
  from?: string
  to?: string
  nonce?: number
  transactionStatus?: string
  [key: string]: unknown
}

/**
 * Generate ID for TransactionDetails
 * Format: "txDetails:{hash}" or "txDetails:{from}:{to}:{nonce}" or use existing id
 *
 * @param parent - TransactionDetails parent object
 * @returns Generated ID string
 */
function generateTransactionDetailsId(parent: TransactionDetailsParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `txDetails:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from hash (most reliable identifier)
  if ('hash' in parent && typeof parent.hash === 'string' && parent.hash) {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `txDetails:${parent.hash.toLowerCase()}:${timestamp}:${randomString}` //all fields required in schema
  }

  // Generate from from, to, and nonce
  if (
    'from' in parent &&
    typeof parent.from === 'string' &&
    parent.from &&
    'to' in parent &&
    typeof parent.to === 'string' &&
    parent.to &&
    'nonce' in parent &&
    typeof parent.nonce === 'number'
  ) {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `txDetails:${parent.from.toLowerCase()}:${parent.to.toLowerCase()}:${parent.nonce}:${timestamp}:${randomString}` //all fields required in schema
  }

  // Fallback: generate unique ID
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `txDetails:${timestamp}:${randomString}`
}

export const TransactionDetailsResolvers = {
  TransactionDetails: {
    id: (parent: ResolversParentTypes['TransactionDetails']) =>
      generateTransactionDetailsId(parent as TransactionDetailsParent),
  },
}

