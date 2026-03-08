/**
 * Nft Transfer Resolver
 *
 * Resolves NftTransfer type with id resolver
 */

import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * NftTransfer parent type
 */
export interface NftTransferParent {
  id?: string
  sender?: string
  recipient?: string
  asset?: { id?: string; tokenId?: string; address?: string; chain?: string }
  nftStandard?: string
  [key: string]: unknown
}

/**
 * Generate ID for NftTransfer
 * Format: "nftTransfer:{sender}:{recipient}:{assetId}" or use existing id
 *
 * @param parent - NftTransfer parent object
 * @returns Generated ID string
 */
function generateNftTransferId(parent: NftTransferParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `nftTransfer:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from sender, recipient, and asset
  const sender = parent.sender || 'unknown'
  const recipient = parent.recipient || 'unknown'
  const assetId = parent.asset?.id || `${parent.asset?.address || 'unknown'}:${parent.asset?.tokenId || 'unknown'}`

  return `nftTransfer:${sender.toLowerCase()}:${recipient.toLowerCase()}:${assetId.toLowerCase()}`
}

export const NftTransferResolvers = {
  NftTransfer: {
    id: (parent: ResolversParentTypes['NftTransfer'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['NftTransfer']['id'] =>
      generateNftTransferId(parent as NftTransferParent),
  },
}

