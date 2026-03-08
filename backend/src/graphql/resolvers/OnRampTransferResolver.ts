/**
 * On Ramp Transfer Resolver
 *
 * Resolves OnRampTransfer type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * OnRampTransfer parent type
 */
export interface OnRampTransferParent {
  id?: string
  transactionReferenceId?: string
  externalSessionId?: string
  token?: { id?: string; address?: string; chain?: string }
  tokenStandard?: string
  [key: string]: unknown
}

/**
 * Generate ID for OnRampTransfer
 * Format: "onRampTransfer:{transactionReferenceId}" or use existing id
 *
 * @param parent - OnRampTransfer parent object
 * @returns Generated ID string
 */
function generateOnRampTransferId(parent: OnRampTransferParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `onRampTransfer:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from transactionReferenceId or externalSessionId
  const transactionReferenceId = parent.transactionReferenceId || parent.externalSessionId
  if (transactionReferenceId && typeof transactionReferenceId === 'string') {
    return `onRampTransfer:${transactionReferenceId}`
  }

  // Fallback: generate unique ID
  return `onRampTransfer:${String(generateTimestamp('unix'))}`
}

export const OnRampTransferResolvers = {
  OnRampTransfer: {
    id: (parent: ResolversParentTypes['OnRampTransfer'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['OnRampTransfer']['id'] =>
      generateOnRampTransferId(parent as OnRampTransferParent),
  },
}

