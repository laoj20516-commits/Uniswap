/**
 * Nft Asset Rarity Resolver
 *
 * Resolves NftAssetRarity type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * NftAssetRarity parent type
 */
export interface NftAssetRarityParent {
  id?: string
  assetId?: string
  provider?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftAssetRarity
 */
function generateNftAssetRarityId(parent: NftAssetRarityParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `nftAssetRarity:${timestamp}:${randomString}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const assetId = parent.assetId || 'unknown'
  const provider = parent.provider || 'unknown'

  return `nftAssetRarity:${assetId}:${provider}`
}

export const NftAssetRarityResolvers = {
  NftAssetRarity: {
    id: (parent: ResolversParentTypes['NftAssetRarity']) =>
      generateNftAssetRarityId(parent as NftAssetRarityParent),
  },
}

