/**
 * Nft Collection Trait Stats Resolver
 *
 * Resolves NftCollectionTraitStats type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftCollectionTraitStats parent type
 */
export interface NftCollectionTraitStatsParent {
  id?: string
  collectionId?: string
  name?: string
  value?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftCollectionTraitStats
 */
function generateNftCollectionTraitStatsId(parent: NftCollectionTraitStatsParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftCollectionTraitStats_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const collectionId = parent.collectionId || 'unknown'
  const name = parent.name || 'unknown'
  const value = parent.value || 'unknown'

  return `nftCollectionTraitStats:${collectionId}:${name}:${value}`
}

export const NftCollectionTraitStatsResolvers = {
  NftCollectionTraitStats: {
    id: (parent: ResolversParentTypes['NftCollectionTraitStats']) =>
      generateNftCollectionTraitStatsId(parent as NftCollectionTraitStatsParent),
  },
}

