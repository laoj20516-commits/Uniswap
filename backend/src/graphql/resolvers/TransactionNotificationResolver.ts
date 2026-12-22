/**
 * Transaction Notification Resolver
 *
 * Resolves TransactionNotification type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'

/**
 * TransactionNotification parent type
 * Based on schema: TransactionNotification has hash and push array
 * Note: chain is not in schema but may be available from query context
 */
export interface TransactionNotificationParent {
  id?: string
  hash?: string
  push?: unknown[]
  chain?: string // May be available from query context, not in schema
  [key: string]: unknown
}

/**
 * Generate ID for TransactionNotification
 * Format: "transactionNotification:{hash}" or "transactionNotification:{chain}:{hash}" if chain available
 * Based on schema: TransactionNotification has hash (required)
 * Note: chain may be available from query context but is not in schema
 *
 * @param parent - TransactionNotification parent object
 * @returns Generated ID string
 */
function generateTransactionNotificationId(
  parent: TransactionNotificationParent | undefined | null
): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `transactionNotification:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from hash (required field in schema)
  const hash = parent.hash || 'unknown'
  // Include chain if available (from query context), otherwise just use hash
  const chain = parent.chain || ''
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return chain
    ? `transactionNotification:${chain}:${hash.toLowerCase()}:${timestamp}:${randomString}`
    : `transactionNotification:${hash.toLowerCase()}:${timestamp}:${randomString}`
}

/**
 * Resolve hash field (schema: String!)
 * Returns parent hash or empty string
 */
function resolveHash(parent: TransactionNotificationParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {return ''}
  const h = parent.hash
  return typeof h === 'string' ? h : ''
}

/**
 * Resolve push field (schema: [PushNotification!]!)
 * Returns parent push array or empty array
 */
function resolvePush(parent: TransactionNotificationParent | undefined | null): unknown[] {
  if (!parent || typeof parent !== 'object') {return []}
  const p = parent.push
  return Array.isArray(p) ? p : []
}

export const TransactionNotificationResolvers = {
  TransactionNotification: {
    id: (parent: ResolversParentTypes['TransactionNotification']) =>
      generateTransactionNotificationId(parent as TransactionNotificationParent),
    hash: (parent: ResolversParentTypes['TransactionNotification']) =>
      resolveHash(parent as TransactionNotificationParent),
    push: (parent: ResolversParentTypes['TransactionNotification']) =>
      resolvePush(parent as TransactionNotificationParent),
  },
}

