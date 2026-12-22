/**
 * Status Resolver
 *
 * Resolves Status type as defined in schema.ts:
 *   type Status {
 *     success: Boolean!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Maybe } from '../../types/graphql.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
import { extractFieldsFromInfo } from '../utils/extractFieldsFromInfo.js'

export const StatusResolvers = {
  Status: {
    /**
     * Resolve Status.success field
     * Schema: success: Boolean! (required)
     */
    success: (parent: Maybe<ResolversParentTypes['Status']>, _args: unknown, _graphQLContext: GraphQLContext, info?: GraphQLResolveInfo): ResolversParentTypes['Status']['success'] => {
      if (!parent || !info) {return false}
      const fields = extractFieldsFromInfo(info)
      return fields.some(f => f.path.includes('success'))
    },
  },
}

