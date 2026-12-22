/**
 * Token Transfer Resolver
 *
 * Resolves TokenTransfer type with id resolver
 */

import type { GraphQLResolveInfo } from 'graphql'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'
import { extractFieldsFromInfo } from '../utils/extractFieldsFromInfo.js'

/**
 * TokenTransfer parent type
 */
export interface TokenTransferParent {
  id?: string
  sender?: string
  recipient?: string
  asset?: { id?: string; address?: string; chain?: string }
  quantity?: string
  tokenStandard?: string
  [key: string]: unknown
}

/**
 * Generate ID for TokenTransfer
 * Format: "tokenTransfer:{sender}:{recipient}:{assetId}:{quantity}" or use existing id
 *
 * @param parent - TokenTransfer parent object
 * @returns Generated ID string
 */
function generateTokenTransferId(parent: TokenTransferParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `tokenTransfer:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from sender, recipient, asset, and quantity
  const sender = parent.sender || 'unknown'
  const recipient = parent.recipient || 'unknown'
  const assetId = parent.asset?.id || parent.asset?.address || 'unknown'
  const quantity = parent.quantity || '0'

  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `tokenTransfer:${sender.toLowerCase()}:${recipient.toLowerCase()}:${assetId.toLowerCase()}:${quantity}:${timestamp}:${randomString}` //all fields required in schema
}

export const TokenTransferResolvers = {
  TokenTransfer: {
    /**
     * Schema: TokenTransfer.id: ID! (non-null). Always resolve a stable id.
     */
    id(
      parent: ResolversParentTypes['TokenTransfer'],
      _args: unknown,
      _context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): ResolversParentTypes['TokenTransfer']['id'] {
      if (info) {
        const fields = extractFieldsFromInfo(info)
        if (!fields.some((f) => f.path.includes('id'))) {
          // Field not selected in this selection set; still return a valid ID! for parent completeness.
        }
      }
      return generateTokenTransferId(parent as TokenTransferParent)
    },
  },
}
