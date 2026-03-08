/**
 * Nft Order Connection Resolver
 *
 * Resolves NftOrderConnection type fields
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftOrderConnectionResolvers = {
  NftOrderConnection: {
    /**
     * Resolve NftOrderConnection.pageInfo field
     */
    pageInfo: (parent: ResolversParentTypes['NftOrderConnection'] & { pageInfo?: { hasPreviousPage?: boolean; hasNextPage?: boolean; startCursor?: string | null; endCursor?: string | null } | null | undefined }) => {
      return (parent?.pageInfo ?? {
        hasPreviousPage: false,
        hasNextPage: false,
        startCursor: null,
        endCursor: null,
      }) as unknown as ResolversParentTypes['NftOrderConnection']['pageInfo']
    },

    /**
     * Resolve NftOrderConnection.edges field
     */
    edges: (parent: ResolversParentTypes['NftOrderConnection'] & { edges?: Array<{ cursor?: string; node?: { id?: string } }> | null | undefined }) => {
      return (parent?.edges ?? []) as unknown as ResolversParentTypes['NftOrderConnection']['edges']
    }
  },
}

