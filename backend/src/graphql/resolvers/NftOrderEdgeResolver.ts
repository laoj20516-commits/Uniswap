/**
 * Nft Order Edge Resolver
 *
 * Resolves NftOrderEdge type fields
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftOrderEdgeResolvers = {
  NftOrderEdge: {
    /**
     * Resolve NftOrderEdge.cursor field
     */
    cursor: (parent: ResolversParentTypes['NftOrderEdge'] & { cursor?: string | null | undefined }) => {
      return (parent?.cursor ?? parent?.node?.id ?? '') as unknown as ResolversParentTypes['NftOrderEdge']['cursor']
    },

    /**
     * Resolve NftOrderEdge.node field
     */
    node: (parent: ResolversParentTypes['NftOrderEdge'] & { node?: { id?: string } | null | undefined }) => {
      return parent?.node as unknown as ResolversParentTypes['NftOrderEdge']['node']
    },
  },
}

