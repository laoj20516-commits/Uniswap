/**
 * Nft Balance Connection Resolver
 *
 * Resolves NftBalanceConnection type fields as defined in schema.ts:
 *   type NftBalanceConnection {
 *     pageInfo: PageInfo!
 *     edges: [NftBalanceEdge!]!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { GraphQLTypename } from '../../types/graphql.js'
import type { PageInfo, ConnectionEdge } from '../utils/pagination.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import { generateNftBalanceId } from './NftBalanceResolver.js'

export const NftBalanceConnectionResolvers = {
  NftBalanceConnection: {
    /**
     * Resolve NftBalanceConnection.pageInfo field
     * Returns PageInfo object with pagination metadata
     * Schema: pageInfo: PageInfo! (required)
     */
    pageInfo: (
      parent: ResolversParentTypes['NftBalanceConnection'] & {
        pageInfo?: PageInfo | null | undefined
      }
    ): ResolversParentTypes['NftBalanceConnection']['pageInfo'] => {
      // Return parent pageInfo if available, otherwise return default empty PageInfo
      return parent?.pageInfo ?? {
        hasPreviousPage: false,
        hasNextPage: false,
        startCursor: undefined,
        endCursor: undefined,
        __typename: GraphQLTypename.PageInfo,
      } as ResolversParentTypes['NftBalanceConnection']['pageInfo']
    },

    /**
     * Resolve NftBalanceConnection.edges field
     * Returns array of NftBalanceEdge objects
     * Schema: edges: [NftBalanceEdge!]! (required array of required edges)
     */
    edges: (
      parent: ResolversParentTypes['NftBalanceConnection'] & {
        edges?: Array<ConnectionEdge<ResolversParentTypes['NftBalance']>> | null | undefined
      }
    ): ResolversParentTypes['NftBalanceConnection']['edges'] => {
      // Return parent edges if available, otherwise return empty array
      return (parent?.edges ?? []) as ResolversParentTypes['NftBalanceConnection']['edges']
    },
  },
}

