/**
 * Nft Activity Resolver
 *
 * Resolves NftActivity type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftActivity parent type
 */
export interface NftActivityParent {
  id?: string
  address?: string
  tokenId?: string
  transactionHash?: string
  timestamp?: number
  [key: string]: unknown
}

/**
 * Generate ID for NftActivity
 */
function generateNftActivityId(parent: NftActivityParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftActivity_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const address = parent.address || 'unknown'
  const tokenId = parent.tokenId || 'unknown'
  const transactionHash = parent.transactionHash || 'unknown'
  const timestamp = parent.timestamp || getCurrentTimestamp()

  if (transactionHash !== 'unknown') {
    return `nftActivity:${address.toLowerCase()}:${tokenId}:${transactionHash.toLowerCase()}:${timestamp}`
  }

  return `nftActivity:${address.toLowerCase()}:${tokenId}:${timestamp}`
}

export const NftActivityResolvers = {
  NftActivity: {
    id: (parent: ResolversParentTypes['NftActivity']) =>
      generateNftActivityId(parent as NftActivityParent),
  },
}

