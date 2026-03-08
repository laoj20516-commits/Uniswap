/**
 * Page Info Resolver
 *
 * Resolves PageInfo type fields
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'

export const PageInfoResolvers = {
  PageInfo: {
    hasPreviousPage: (parent: { hasPreviousPage?: boolean }, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PageInfo']['hasPreviousPage'] => parent?.hasPreviousPage ?? false as unknown as ResolversParentTypes['PageInfo']['hasPreviousPage'],
    hasNextPage: (parent: { hasNextPage?: boolean }, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PageInfo']['hasNextPage'] => parent?.hasNextPage ?? false as unknown as ResolversParentTypes['PageInfo']['hasNextPage'],
    startCursor: (parent: { startCursor?: string | null }, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PageInfo']['startCursor'] => parent?.startCursor ?? null as unknown as ResolversParentTypes['PageInfo']['startCursor'],
    endCursor: (parent: { endCursor?: string | null }, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PageInfo']['endCursor'] => parent?.endCursor ?? null as unknown as ResolversParentTypes['PageInfo']['endCursor'],
  },
}

