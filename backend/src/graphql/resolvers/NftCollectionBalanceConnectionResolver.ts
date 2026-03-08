/**
 * Nft Collection Balance Connection Resolver
 *
 * Resolves NftCollectionBalanceConnection type fields as defined in schema.ts:
 *   type NftCollectionBalanceConnection {
 *     pageInfo: PageInfo!
 *     edges: [NftCollectionBalanceEdge!]!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { GraphQLTypename } from '../../types/graphql.js'
import type { PageInfo, ConnectionEdge } from '../utils/pagination.js'

export const NftCollectionBalanceConnectionResolvers = {
  NftCollectionBalanceConnection: {
    /**
     * Resolve NftCollectionBalanceConnection.pageInfo field
     * Returns PageInfo object with pagination metadata
     * Schema: pageInfo: PageInfo! (required)
     */
    pageInfo: (
      parent: ResolversParentTypes['NftCollectionBalanceConnection'] & {
        pageInfo?: PageInfo | null | undefined
      }
    ): ResolversParentTypes['NftCollectionBalanceConnection']['pageInfo'] => {
      // Return parent pageInfo if available, otherwise return default empty PageInfo
      return (
        parent?.pageInfo ?? {
          hasPreviousPage: false,
          hasNextPage: false,
          startCursor: undefined,
          endCursor: undefined,
          __typename: GraphQLTypename.PageInfo,
        }
      ) as ResolversParentTypes['NftCollectionBalanceConnection']['pageInfo']
    },

    /**
     * Resolve NftCollectionBalanceConnection.edges field
     * Returns array of NftCollectionBalanceEdge objects
     * Schema: edges: [NftCollectionBalanceEdge!]! (required array of required edges)
     */
    edges: (
      parent: ResolversParentTypes['NftCollectionBalanceConnection'] & {
        edges?: Array<ConnectionEdge<ResolversParentTypes['NftCollectionBalance']>> | null | undefined
      }
    ): ResolversParentTypes['NftCollectionBalanceConnection']['edges'] => {
      // Return parent edges if available, otherwise return empty array
      return (parent?.edges ?? []) as ResolversParentTypes['NftCollectionBalanceConnection']['edges']
    },
  },
}

