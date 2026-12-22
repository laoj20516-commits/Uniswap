/**
 * AssetActivityEdge field resolvers (cursor / node).
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const AssetActivityEdgeResolvers = {
  AssetActivityEdge: {
    cursor: (parent: ResolversParentTypes['AssetActivityEdge'] & { cursor?: string | null | undefined }) => {
      return (parent?.cursor ?? parent?.node?.id ?? '') as unknown as ResolversParentTypes['AssetActivityEdge']['cursor']
    },

    node: (parent: ResolversParentTypes['AssetActivityEdge'] & { node?: { id?: string } | null | undefined }) => {
      return parent?.node as unknown as ResolversParentTypes['AssetActivityEdge']['node']
    },
  },
}
