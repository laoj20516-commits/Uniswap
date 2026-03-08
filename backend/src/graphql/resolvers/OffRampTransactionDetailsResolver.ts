/**
 * Off Ramp Transaction Details Resolver
 *
 * Resolves OffRampTransactionDetails type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * OffRampTransactionDetails parent type
 */
export interface OffRampTransactionDetailsParent {
  id?: string
  senderAddress?: string
  status?: string
  offRampTransfer?: {
    transactionReferenceId?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

/**
 * Generate ID for OffRampTransactionDetails
 * Format: "offRampTx:{senderAddress}:{transactionReferenceId}" or use existing id
 *
 * @param parent - OffRampTransactionDetails parent object
 * @returns Generated ID string
 */
function generateOffRampTransactionDetailsId(
  parent: OffRampTransactionDetailsParent | undefined | null
): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `offRampTx:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from senderAddress and transactionReferenceId (most reliable)
  const senderAddress = parent.senderAddress
  const transactionReferenceId = parent.offRampTransfer?.transactionReferenceId

  if (
    senderAddress &&
    typeof senderAddress === 'string' &&
    transactionReferenceId &&
    typeof transactionReferenceId === 'string'
  ) {
    return `offRampTx:${senderAddress.toLowerCase()}:${transactionReferenceId}`
  }

  // Generate from senderAddress only
  if (senderAddress && typeof senderAddress === 'string') {
    return `offRampTx:${senderAddress.toLowerCase()}:${String(generateTimestamp('unix'))}`
  }

  // Fallback: generate unique ID
  return `offRampTx:${String(generateTimestamp('unix'))}`
}

export const OffRampTransactionDetailsResolvers = {
  OffRampTransactionDetails: {
    id: (parent: ResolversParentTypes['OffRampTransactionDetails'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['OffRampTransactionDetails']['id'] =>
      generateOffRampTransactionDetailsId(parent as OffRampTransactionDetailsParent),
  },
}

