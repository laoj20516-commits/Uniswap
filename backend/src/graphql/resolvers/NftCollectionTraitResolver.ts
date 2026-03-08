/**
 * Nft Collection Trait Resolver
 *
 * Resolves NftCollectionTrait type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftCollectionTrait parent type
 */
export interface NftCollectionTraitParent {
  id?: string
  collectionId?: string
  name?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftCollectionTrait
 */
function generateNftCollectionTraitId(parent: NftCollectionTraitParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftCollectionTrait_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const collectionId = parent.collectionId || 'unknown'
  const name = parent.name || 'unknown'

  return `nftCollectionTrait:${collectionId}:${name}`
}

export const NftCollectionTraitResolvers = {
  NftCollectionTrait: {
    id: (parent: ResolversParentTypes['NftCollectionTrait']) =>
      generateNftCollectionTraitId(parent as NftCollectionTraitParent),
  },
}

