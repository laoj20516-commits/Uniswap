/**
 * Nft Collection Edge Resolver
 *
 * Resolves NftCollectionEdge type fields
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftCollectionEdgeResolvers = {
  NftCollectionEdge: {
    cursor: (parent: { cursor?: string | null | undefined; node?: { id?: string } | null | undefined }) =>
      (parent?.cursor ?? parent?.node?.id ?? '') as unknown as ResolversParentTypes['NftCollectionEdge']['cursor'],
    node: (parent: { node?: { id?: string } | null | undefined }) => parent?.node as unknown as ResolversParentTypes['NftCollectionEdge']['node'],
  },
}

