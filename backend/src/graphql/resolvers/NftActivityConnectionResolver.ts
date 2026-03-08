/**
 * Nft Activity Connection Resolver
 *
 * Resolves NftActivityConnection type fields as defined in schema.ts:
 *   type NftActivityConnection {
 *     pageInfo: PageInfo!
 *     edges: [NftActivityEdge!]!
 *   }
 *
 * Resolver signature aligned with NftBalanceConnectionResolver / NetworkFeeResolver: (parent, args, context, info?).
 */

import type { GraphQLResolveInfo } from 'graphql'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { GraphQLTypename } from '../../types/graphql.js'
import type { PageInfo, ConnectionEdge } from '../utils/pagination.js'
import type { GraphQLContext } from '../server.js'

export const NftActivityConnectionResolvers = {
  NftActivityConnection: {
    /**
     * Resolve NftActivityConnection.pageInfo field
     * Returns PageInfo object with pagination metadata
     * Schema: pageInfo: PageInfo! (required)
     */
    pageInfo: (
      parent: ResolversParentTypes['NftActivityConnection'] & {
        pageInfo?: PageInfo | null | undefined
      },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): ResolversParentTypes['NftActivityConnection']['pageInfo'] => {
      return (parent?.pageInfo ?? {
        hasPreviousPage: false,
        hasNextPage: false,
        startCursor: undefined,
        endCursor: undefined,
        __typename: GraphQLTypename.PageInfo,
      }) as ResolversParentTypes['NftActivityConnection']['pageInfo']
    },

    /**
     * Resolve NftActivityConnection.edges field
     * Returns array of NftActivityEdge objects
     * Schema: edges: [NftActivityEdge!]! (required array of required edges)
     */
    edges: (
      parent: ResolversParentTypes['NftActivityConnection'] & {
        edges?: Array<ConnectionEdge<ResolversParentTypes['NftActivity']>> | null | undefined
      },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): ResolversParentTypes['NftActivityConnection']['edges'] => {
      return (parent?.edges ?? []) as ResolversParentTypes['NftActivityConnection']['edges']
    },
  },
}

