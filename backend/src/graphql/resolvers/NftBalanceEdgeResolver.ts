/**
 * Nft Balance Edge Resolver
 *
 * Resolves NftBalanceEdge type fields as defined in schema.ts:
 *   type NftBalanceEdge {
 *     cursor: String!
 *     node: NftBalance!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateNftBalanceId } from './NftBalanceResolver.js'
import type { NftBalanceParent } from './NftBalanceResolver.js'

export const NftBalanceEdgeResolvers = {
  NftBalanceEdge: {
    /**
     * Resolve NftBalanceEdge.cursor field
     * Generates cursor from node.id if cursor is not provided
     * Schema: cursor: String! (required)
     */
    cursor: (parent: ResolversParentTypes['NftBalanceEdge'] & { cursor?: string | null | undefined }) => {
      return (parent?.cursor ?? parent?.node?.id ?? generateNftBalanceId(parent?.node as NftBalanceParent | null | undefined)) as unknown as ResolversParentTypes['NftBalanceEdge']['cursor']
    },

    /**
     * Resolve NftBalanceEdge.node field
     * Returns the NftBalance node
     * Schema: node: NftBalance! (required)
     */
    node: (parent: ResolversParentTypes['NftBalanceEdge'] & { node?: NftBalanceParent | null | undefined }) => {
      return (parent?.node as NftBalanceParent | null | undefined ?? null) as ResolversParentTypes['NftBalanceEdge']['node']
    },
  },
}

