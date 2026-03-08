/**
 * On Ramp Transaction Details Resolver
 *
 * Resolves OnRampTransactionDetails type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * OnRampTransactionDetails parent type
 */
export interface OnRampTransactionDetailsParent {
  id?: string
  receiverAddress?: string
  status?: string
  onRampTransfer?: {
    transactionReferenceId?: string
    externalSessionId?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

/**
 * Generate ID for OnRampTransactionDetails
 * Format: "onRampTx:{receiverAddress}:{transactionReferenceId}" or use existing id
 *
 * @param parent - OnRampTransactionDetails parent object
 * @returns Generated ID string
 */
function generateOnRampTransactionDetailsId(
  parent: OnRampTransactionDetailsParent | undefined | null
): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `onRampTx:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from receiverAddress and transactionReferenceId (most reliable)
  const receiverAddress = parent.receiverAddress
  const transactionReferenceId =
    parent.onRampTransfer?.transactionReferenceId || parent.onRampTransfer?.externalSessionId

  if (
    receiverAddress &&
    typeof receiverAddress === 'string' &&
    transactionReferenceId &&
    typeof transactionReferenceId === 'string'
  ) {
    return `onRampTx:${receiverAddress.toLowerCase()}:${transactionReferenceId}`
  }

  // Generate from receiverAddress only
  if (receiverAddress && typeof receiverAddress === 'string') {
    return `onRampTx:${receiverAddress.toLowerCase()}:${String(generateTimestamp('unix'))}`
  }

  // Fallback: generate unique ID
  return `onRampTx:${String(generateTimestamp('unix'))}`
}

export const OnRampTransactionDetailsResolvers = {
  OnRampTransactionDetails: {
    id: (parent: ResolversParentTypes['OnRampTransactionDetails'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['OnRampTransactionDetails']['id'] =>
      generateOnRampTransactionDetailsId(parent as OnRampTransactionDetailsParent),
  },
}

