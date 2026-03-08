/**
 * Token Approval Resolver
 *
 * Resolves TokenApproval type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * TokenApproval parent type
 */
export interface TokenApprovalParent {
  id?: string
  asset?: { id?: string; address?: string; chain?: string }
  approvedAddress?: string
  quantity?: string
  tokenStandard?: string
  [key: string]: unknown
}

/**
 * Generate ID for TokenApproval
 * Format: "tokenApproval:{assetId}:{approvedAddress}:{quantity}" or use existing id
 *
 * @param parent - TokenApproval parent object
 * @returns Generated ID string
 */
function generateTokenApprovalId(parent: TokenApprovalParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `tokenApproval:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from asset, approvedAddress, and quantity
  const assetId = parent.asset?.id || parent.asset?.address || 'unknown'
  const approvedAddress = parent.approvedAddress || 'unknown'
  const quantity = parent.quantity || '0'
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `tokenApproval:${assetId.toLowerCase()}:${approvedAddress.toLowerCase()}:${quantity}:${timestamp}:${randomString}` //all fields required in schema
}

export const TokenApprovalResolvers = {
  TokenApproval: {
    id: (parent: ResolversParentTypes['TokenApproval']) =>
      generateTokenApprovalId(parent as TokenApprovalParent),
  },
}

