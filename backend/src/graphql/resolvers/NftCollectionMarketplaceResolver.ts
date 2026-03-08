/**
 * Nft Collection Marketplace Resolver
 *
 * Resolves NftCollectionMarketplace type with id resolver
 * Schema: type NftCollectionMarketplace {
 *   id: ID!
 *   marketplace: NftMarketplace
 *   listings: Int
 *   floorPrice: Float
 * }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { NftMarketplace } from '../../types/graphql.js'
import { NftMarketplace as NftMarketplaceEnum } from '../../types/graphql.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftCollectionMarketplace parent type
 * Based on schema: NftCollectionMarketplace has id, marketplace, listings, floorPrice
 */
export interface NftCollectionMarketplaceParent {
  id?: string
  marketplace?: NftMarketplace
  listings?: number | null
  floorPrice?: number | null
  [key: string]: unknown
}

/**
 * Generate ID for NftCollectionMarketplace
 * Format: "nftCollectionMarketplace:{marketplace}:{id}" or use existing id
 * Based on schema: NftCollectionMarketplace has id (ID!) and marketplace (NftMarketplace)
 *
 * @param parent - NftCollectionMarketplace parent object
 * @returns Generated ID string
 */
function generateNftCollectionMarketplaceId(parent: NftCollectionMarketplaceParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftCollectionMarketplace_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from marketplace and existing id (if available)
  // Note: NftCollectionMarketplace doesn't have collectionId field in schema
  const marketplace = parent.marketplace || NftMarketplaceEnum.Opensea
  const existingId = parent.id || `marketplace_${getCurrentTimestamp()}`

  return `nftCollectionMarketplace:${marketplace}:${existingId}`
}

export const NftCollectionMarketplaceResolvers = {
  NftCollectionMarketplace: {
    id: (parent: ResolversParentTypes['NftCollectionMarketplace']) =>
      generateNftCollectionMarketplaceId(parent as NftCollectionMarketplaceParent),
  },
}

