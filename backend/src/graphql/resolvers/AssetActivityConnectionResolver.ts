/**
 * AssetActivityConnection field resolvers (pageInfo / edges).
 */

import type { GraphQLResolveInfo } from 'graphql'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { GraphQLTypename } from '../../types/graphql.js'
import type { PageInfo, ConnectionEdge } from '../utils/pagination.js'
import type { GraphQLContext } from '../server.js'

export const AssetActivityConnectionResolvers = {
  AssetActivityConnection: {
    pageInfo: (
      parent: ResolversParentTypes['AssetActivityConnection'] & {
        pageInfo?: PageInfo | null | undefined
      },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): ResolversParentTypes['AssetActivityConnection']['pageInfo'] => {
      return (parent?.pageInfo ?? {
        hasPreviousPage: false,
        hasNextPage: false,
        startCursor: undefined,
        endCursor: undefined,
        __typename: GraphQLTypename.PageInfo,
      }) as ResolversParentTypes['AssetActivityConnection']['pageInfo']
    },

    edges: (
      parent: ResolversParentTypes['AssetActivityConnection'] & {
        edges?: Array<ConnectionEdge<ResolversParentTypes['AssetActivity']>> | null | undefined
      },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): ResolversParentTypes['AssetActivityConnection']['edges'] => {
      return (parent?.edges ?? []) as ResolversParentTypes['AssetActivityConnection']['edges']
    },
  },
}
