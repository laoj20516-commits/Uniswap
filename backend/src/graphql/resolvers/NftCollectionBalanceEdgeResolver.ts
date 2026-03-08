/**
 * Nft Collection Balance Edge Resolver
 *
 * Resolves NftCollectionBalanceEdge type fields as defined in schema.ts:
 *   type NftCollectionBalanceEdge {
 *     cursor: String!
 *     node: NftCollectionBalance!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftCollectionBalanceEdgeResolvers = {
  NftCollectionBalanceEdge: {
    /**
     * Resolve NftCollectionBalanceEdge.cursor field
     * Generates cursor from node.id if cursor is not provided
     * Schema: cursor: String! (required)
     */
    cursor: (parent: ResolversParentTypes['NftCollectionBalanceEdge'] & { cursor?: string | null | undefined }) => {
      return (parent?.cursor ?? parent?.node?.id ?? '') as unknown as ResolversParentTypes['NftCollectionBalanceEdge']['cursor']
    },

    /**
     * Resolve NftCollectionBalanceEdge.node field
     * Returns the NftCollectionBalance node
     * Schema: node: NftCollectionBalance! (required)
     */
    node: (parent: ResolversParentTypes['NftCollectionBalanceEdge'] & { node?: { id?: string } | null | undefined }) => {
      return parent?.node as unknown as ResolversParentTypes['NftCollectionBalanceEdge']['node']
    },
  },
}

