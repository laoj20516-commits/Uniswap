/**
 * Off Ramp Transfer Resolver
 *
 * Resolves OffRampTransfer type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Chain } from '../../types/chain.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * OffRampTransfer parent type
 */
export interface OffRampTransferParent {
  id?: string
  transactionReferenceId?: string
  externalSessionId?: string
  token?: { id?: string; address?: string; chain?: Chain }
  tokenStandard?: string
  [key: string]: unknown
}

/**
 * Generate ID for OffRampTransfer
 * Format: "offRampTransfer:{transactionReferenceId}" or use existing id
 *
 * @param parent - OffRampTransfer parent object
 * @returns Generated ID string
 */
function generateOffRampTransferId(parent: OffRampTransferParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `offRampTransfer:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from transactionReferenceId or externalSessionId
  const transactionReferenceId = parent.transactionReferenceId || parent.externalSessionId
  if (transactionReferenceId && typeof transactionReferenceId === 'string') {
    return `offRampTransfer:${transactionReferenceId}`
  }

  // Fallback: generate unique ID
  return `offRampTransfer:${String(generateTimestamp('unix'))}`
}

export const OffRampTransferResolvers = {
  OffRampTransfer: {
    id: (parent: ResolversParentTypes['OffRampTransfer'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['OffRampTransfer']['id'] =>
      generateOffRampTransferId(parent as OffRampTransferParent),
  },
}

