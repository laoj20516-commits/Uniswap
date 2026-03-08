/**
 * Nft Balance Resolver
 *
 * Resolves NftBalance type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * NftBalance parent type
 */
export interface NftBalanceParent {
  id?: string
  ownedAsset?: { id?: string; tokenId?: string; address?: string }
  ownerAddress?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftBalance (exported for use by NftBalanceConnectionResolver / NftBalanceEdgeResolver).
 */
export function generateNftBalanceId(parent: NftBalanceParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `nftBalance:${timestamp}:${randomString}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const ownerAddress = parent.ownerAddress || 'unknown'
  const assetId = parent.ownedAsset?.id || parent.ownedAsset?.tokenId || 'unknown'
  const address = parent.ownedAsset?.address || 'unknown'

  return `nftBalance:${ownerAddress.toLowerCase()}:${address.toLowerCase()}:${assetId}`
}

export const NftBalanceResolvers = {
  NftBalance: {
    id: (parent: ResolversParentTypes['NftBalance']) =>
      generateNftBalanceId(parent as NftBalanceParent),
  },
}

