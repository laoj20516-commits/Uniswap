/**
 * Nft Approve For All Resolver
 *
 * Resolves NftApproveForAll type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Chain } from '../../types/chain.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * NftApproveForAll parent type
 */
export interface NftApproveForAllParent {
  id?: string
  asset?: { id?: string; tokenId?: string; address?: string; chain?: Chain }
  operatorAddress?: string
  nftStandard?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftApproveForAll
 * Format: "nftApproveForAll:{assetId}:{operatorAddress}" or use existing id
 *
 * @param parent - NftApproveForAll parent object
 * @returns Generated ID string
 */
function generateNftApproveForAllId(parent: NftApproveForAllParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `nftApproveForAll:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from asset and operatorAddress
  const assetId = parent.asset?.id || `${parent.asset?.address || 'unknown-address'}:${parent.asset?.tokenId || 'unknown-token-id'}`
  const operatorAddress = parent.operatorAddress || 'unknown-operator-address'

  return `nftApproveForAll:${assetId.toLowerCase()}:${operatorAddress.toLowerCase()}`
}

export const NftApproveForAllResolvers = {
  NftApproveForAll: {
    id: (parent: ResolversParentTypes['NftApproveForAll']) =>
      generateNftApproveForAllId(parent as NftApproveForAllParent),
  },
}

