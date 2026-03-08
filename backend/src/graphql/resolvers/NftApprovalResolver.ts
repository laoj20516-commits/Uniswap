/**
 * Nft Approval Resolver
 *
 * Resolves NftApproval type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * NftApproval parent type
 */
export interface NftApprovalParent {
  id?: string
  asset?: { id?: string; tokenId?: string; address?: string }
  approvedAddress?: string
  nftStandard?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftApproval
 * Format: "nftApproval:{assetId}:{approvedAddress}" or use existing id
 *
 * @param parent - NftApproval parent object
 * @returns Generated ID string
 */
function generateNftApprovalId(parent: NftApprovalParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `nftApproval:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from asset and approvedAddress
  const assetId = parent.asset?.id || `${parent.asset?.address || 'unknown'}:${parent.asset?.tokenId || 'unknown'}`
  const approvedAddress = parent.approvedAddress || 'unknown'

  return `nftApproval:${assetId.toLowerCase()}:${approvedAddress.toLowerCase()}`
}

export const NftApprovalResolvers = {
  NftApproval: {
    id: (parent: ResolversParentTypes['NftApproval']) =>
      generateNftApprovalId(parent as NftApprovalParent),
  },
}

