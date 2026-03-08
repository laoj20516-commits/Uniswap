/**
 * Nft Asset Edge Resolver
 *
 * Resolves NftAssetEdge type fields as defined in schema.ts:
 *   type NftAssetEdge {
 *     cursor: String!
 *     node: NftAsset!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftAssetEdgeResolvers = {
  NftAssetEdge: {
    /**
     * Resolve NftAssetEdge.cursor field
     * Generates cursor from node.id if cursor is not provided
     * Schema: cursor: String! (required)
     */
    cursor: (parent: ResolversParentTypes['NftAssetEdge'] & { cursor?: string | null | undefined }) => {
      return (parent?.cursor ?? parent?.node?.id ?? '') as unknown as ResolversParentTypes['NftAssetEdge']['cursor']
    },

    /**
     * Resolve NftAssetEdge.node field
     * Returns the NftAsset node
     * Schema: node: NftAsset! (required)
     */
    node: (parent: ResolversParentTypes['NftAssetEdge'] & { node?: { id?: string } | null | undefined }) => {
      return parent?.node as unknown as ResolversParentTypes['NftAssetEdge']['node']
    },
  },
}

