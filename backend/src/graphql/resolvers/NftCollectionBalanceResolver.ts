/**
 * Nft Collection Balance Resolver
 *
 * Resolves NftCollectionBalance type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { NftCollectionBalance } from '../../types/graphql.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
/**
 * NftCollectionBalance parent type
 */
export interface NftCollectionBalanceParent {
  id?: string
  address?: NftCollectionBalance['address']
  name?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftCollectionBalance
 */
function generateNftCollectionBalanceId(parent: NftCollectionBalanceParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftCollectionBalance_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const address = parent.address || 'unknown-address'
  const name = parent.name || 'unknown-collection-name'

  return `nftCollectionBalance:${address.toLowerCase()}:${name.toLowerCase()}:${parent.id || 'unknown-id'}_${getCurrentTimestamp()}`
}

export const NftCollectionBalanceResolvers = {
  NftCollectionBalance: {
    id: (parent: ResolversParentTypes['NftCollectionBalance']) =>
      generateNftCollectionBalanceId(parent as NftCollectionBalanceParent),
  },
}

