/**
 * Nft Route Response Resolver
 *
 * Resolves NftRouteResponse type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/**
 * NftRouteResponse parent type
 */
export interface NftRouteResponseParent {
  id?: string
  toAddress?: string
  calldata?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftRouteResponse
 */
function generateNftRouteResponseId(parent: NftRouteResponseParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    return `nftRouteResponse_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  }

  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const toAddress = parent.toAddress || 'unknown'
  const timestamp = getCurrentTimestamp()

  return `nftRouteResponse:${toAddress.toLowerCase()}:${timestamp}`
}

export const NftRouteResponseResolvers = {
  NftRouteResponse: {
    id: (parent: ResolversParentTypes['NftRouteResponse']) =>
      generateNftRouteResponseId(parent as NftRouteResponseParent),
  },
}

