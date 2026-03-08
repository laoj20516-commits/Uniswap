/**
 * Nft Asset Trait Resolver
 *
 * Resolves NftAssetTrait type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * NftAssetTrait parent type
 */
export interface NftAssetTraitParent {
  id?: string
  assetId?: string
  name?: string
  value?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftAssetTrait
 */
function generateNftAssetTraitId(parent: NftAssetTraitParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `nftAssetTrait:${timestamp}:${randomString}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const assetId = parent.assetId || 'unknown'
  const name = parent.name || 'unknown'
  const value = parent.value || 'unknown'

  return `nftAssetTrait:${assetId}:${name}:${value}`
}

export const NftAssetTraitResolvers = {
  NftAssetTrait: {
    id: (parent: ResolversParentTypes['NftAssetTrait']) =>
      generateNftAssetTraitId(parent as NftAssetTraitParent),
  },
}

