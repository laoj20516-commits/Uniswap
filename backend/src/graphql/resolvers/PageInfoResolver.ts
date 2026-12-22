/**
 * Page Info Resolver
 *
 * Resolves PageInfo type fields.
 * Upstream: `Maybe<T> = T | undefined` — absent optional fields return undefined (not null).
 */

import type { GraphQLResolveInfo } from 'graphql'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'

export const PageInfoResolvers = {
  PageInfo: {
    hasPreviousPage: (
      parent: { hasPreviousPage?: boolean | null },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): ResolversParentTypes['PageInfo']['hasPreviousPage'] => parent?.hasPreviousPage ?? false,

    hasNextPage: (
      parent: { hasNextPage?: boolean | null },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): ResolversParentTypes['PageInfo']['hasNextPage'] => parent?.hasNextPage ?? false,

    startCursor: (
      parent: { startCursor?: string | null },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): ResolversParentTypes['PageInfo']['startCursor'] => parent?.startCursor ?? undefined,

    endCursor: (
      parent: { endCursor?: string | null },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): ResolversParentTypes['PageInfo']['endCursor'] => parent?.endCursor ?? undefined,
  },
}
