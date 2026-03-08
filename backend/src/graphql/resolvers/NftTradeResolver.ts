/**
 * Nft Trade Resolver
 *
 * Resolves NftTrade type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftTrade parent type
 */
export interface NftTradeParent {
  id?: string
  contractAddress?: string
  tokenId?: string
  marketplace?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftTrade
 */
function generateNftTradeId(parent: NftTradeParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftTrade_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const contractAddress = parent.contractAddress || 'unknown'
  const tokenId = parent.tokenId || 'unknown'
  const marketplace = parent.marketplace || 'unknown'

  return `nftTrade:${contractAddress.toLowerCase()}:${tokenId}:${marketplace.toLowerCase()}`
}

export const NftTradeResolvers = {
  NftTrade: {
    id: (parent: ResolversParentTypes['NftTrade']) =>
      generateNftTradeId(parent as NftTradeParent),
  },
}

