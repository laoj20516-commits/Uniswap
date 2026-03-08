/**
 * Nft Profile Resolver
 *
 * Resolves NftProfile type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftProfile parent type
 */
export interface NftProfileParent {
  id?: string
  address?: string
  username?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftProfile
 */
function generateNftProfileId(parent: NftProfileParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftProfile_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const address = parent.address || 'unknown'
  const username = parent.username || 'unknown'

  if (username !== 'unknown') {
    return `nftProfile:${address.toLowerCase()}:${username}`
  }

  return `nftProfile:${address.toLowerCase()}`
}

export const NftProfileResolvers = {
  NftProfile: {
    id: (parent: ResolversParentTypes['NftProfile']) =>
      generateNftProfileId(parent as NftProfileParent),
  },
}

