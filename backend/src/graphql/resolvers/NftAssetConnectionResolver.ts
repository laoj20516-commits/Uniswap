/**
 * Nft Asset Connection Resolver
 *
 * Resolves NftAssetConnection type fields as defined in schema.ts:
 *   type NftAssetConnection {
 *     pageInfo: PageInfo!
 *     edges: [NftAssetEdge!]!
 *     totalCount: Int
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { GraphQLTypename } from '../../types/graphql.js'
import type { Maybe } from '../../types/graphql.js'
import type { PageInfo, ConnectionEdge } from '../utils/pagination.js'

export const NftAssetConnectionResolvers = {
  NftAssetConnection: {
    /**
     * Resolve NftAssetConnection.pageInfo field
     * Returns PageInfo object with pagination metadata
     * Schema: pageInfo: PageInfo! (required)
     */
    pageInfo: (
      parent: ResolversParentTypes['NftAssetConnection'] & {
        pageInfo?: PageInfo | null | undefined
      }
    ): ResolversParentTypes['NftAssetConnection']['pageInfo'] => {
      // Return parent pageInfo if available, otherwise return default empty PageInfo
      return (
        parent?.pageInfo ?? {
          hasPreviousPage: false,
          hasNextPage: false,
          startCursor: undefined,
          endCursor: undefined,
          __typename: GraphQLTypename.PageInfo,
        }
      ) as ResolversParentTypes['NftAssetConnection']['pageInfo']
    },

    /**
     * Resolve NftAssetConnection.edges field
     * Returns array of NftAssetEdge objects
     * Schema: edges: [NftAssetEdge!]! (required array of required edges)
     */
    edges: (
      parent: ResolversParentTypes['NftAssetConnection'] & {
        edges?: Array<ConnectionEdge<ResolversParentTypes['NftAsset']>> | null | undefined
      }
    ): ResolversParentTypes['NftAssetConnection']['edges'] => {
      // Return parent edges if available, otherwise return empty array
      return (parent?.edges ?? []) as ResolversParentTypes['NftAssetConnection']['edges']
    },

    /**
     * Resolve NftAssetConnection.totalCount field
     * Returns total count of items (optional field)
     * Schema: totalCount: Int (optional)
     */
    totalCount: (
      parent: ResolversParentTypes['NftAssetConnection'] & {
        totalCount?: number | null | undefined
      }
    ): Maybe<number> => {
      if (!parent) {return undefined}
      const totalCount = parent.totalCount
      // Validate totalCount is a valid number
      if (typeof totalCount === 'number' && !isNaN(totalCount) && isFinite(totalCount) && totalCount >= 0) {
        return Math.floor(totalCount) // Ensure it's an integer
      }
      // If edges are available, calculate from edges length
      if (parent.edges && Array.isArray(parent.edges)) {
        return parent.edges.length
      }
      return undefined
    },
  },
}

