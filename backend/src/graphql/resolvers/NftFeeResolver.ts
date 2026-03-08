/**
 * Nft Fee Resolver
 *
 * Resolves NftFee type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftFee parent type
 */
export interface NftFeeParent {
  id?: string
  payoutAddress?: string
  basisPoints?: number
  [key: string]: unknown
}

/**
 * Generate ID for NftFee
 */
function generateNftFeeId(parent: NftFeeParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftFee_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const payoutAddress = parent.payoutAddress || 'unknown'
  const basisPoints = parent.basisPoints || 0

  return `nftFee:${payoutAddress.toLowerCase()}:${basisPoints}`
}

export const NftFeeResolvers = {
  NftFee: {
    id: (parent: ResolversParentTypes['NftFee']) =>
      generateNftFeeId(parent as NftFeeParent),
  },
}

