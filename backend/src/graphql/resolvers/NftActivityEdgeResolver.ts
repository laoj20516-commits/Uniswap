/**
 * Nft Activity Edge Resolver
 *
 * Resolves NftActivityEdge type fields as defined in schema.ts:
 *   type NftActivityEdge {
 *     cursor: String!
 *     node: NftActivity!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftActivityEdgeResolvers = {
  NftActivityEdge: {
    /**
     * Resolve NftActivityEdge.cursor field
     * Generates cursor from node.id if cursor is not provided
     * Schema: cursor: String! (required)
     */
    cursor: (parent: ResolversParentTypes['NftActivityEdge'] & { cursor?: string | null | undefined }) => {
      return (parent?.cursor ?? parent?.node?.id ?? '') as unknown as ResolversParentTypes['NftActivityEdge']['cursor']
    },

    /**
     * Resolve NftActivityEdge.node field
     * Returns the NftActivity node
     * Schema: node: NftActivity! (required)
     */
    node: (parent: ResolversParentTypes['NftActivityEdge'] & { node?: { id?: string } | null | undefined }) => {
      return parent?.node as unknown as ResolversParentTypes['NftActivityEdge']['node']
    },
  },
}

