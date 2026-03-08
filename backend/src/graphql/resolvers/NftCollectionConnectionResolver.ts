/**
 * Nft Collection Connection Resolver
 *
 * Resolves NftCollectionConnection type fields
 *
 * Schema Definition:
 *   type NftCollectionConnection {
 *     pageInfo: PageInfo!
 *     edges: [NftCollectionEdge!]!
 *   }
 *
 *   type PageInfo {
 *     hasPreviousPage: Boolean
 *     hasNextPage: Boolean
 *     startCursor: String
 *     endCursor: String
 *   }
 *
 *   type NftCollectionEdge {
 *     cursor: String!
 *     node: NftCollection!
 *   }
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

export const NftCollectionConnectionResolvers = {
  NftCollectionConnection: {
    /**
     * Resolve NftCollectionConnection.pageInfo field
     *
     * Returns PageInfo object with pagination metadata.
     * Schema: pageInfo: PageInfo! (required)
     *
     * Note: startCursor and endCursor are optional String fields (not String!),
     * so they can be null. This matches PageInfoResolver implementation.
     * The normalizePageInfoCursors function converts null to undefined for caching,
     * but resolvers should use null to match GraphQL's Maybe<String> type.
     */
    pageInfo: (
      parent: ResolversParentTypes['NftCollectionConnection'] & {
        pageInfo?: {
          hasPreviousPage?: boolean
          hasNextPage?: boolean
          startCursor?: string | null | undefined
          endCursor?: string | null | undefined
        } | null | undefined
      }
    ): ResolversParentTypes['NftCollectionConnection']['pageInfo'] => {
      // Return parent pageInfo if available, otherwise return default empty PageInfo
      // Default values match schema: Boolean fields default to false, String fields are optional (can be null)
      // Note: Using null (not undefined) to match PageInfoResolver and GraphQL's Maybe<String> type
      return (
        parent?.pageInfo ?? {
          hasPreviousPage: false,
          hasNextPage: false,
          startCursor: null, // String (optional) - use null to match GraphQL's Maybe<String> and PageInfoResolver
          endCursor: null, // String (optional) - use null to match GraphQL's Maybe<String> and PageInfoResolver
        }
      ) as ResolversParentTypes['NftCollectionConnection']['pageInfo']
    },

    /**
     * Resolve NftCollectionConnection.edges field
     *
     * Returns array of NftCollectionEdge objects.
     * Schema: edges: [NftCollectionEdge!]! (required array of required edges)
     *
     * Each edge contains:
     *   - cursor: String! (required)
     *   - node: NftCollection! (required)
     *
     * Note: Individual edge fields (cursor, node) are resolved by NftCollectionEdgeResolver.
     */
    edges: (
      parent: ResolversParentTypes['NftCollectionConnection'] & {
        edges?: Array<{
          cursor?: string
          node?: ResolversParentTypes['NftCollection']
        }> | null | undefined
      }
    ): ResolversParentTypes['NftCollectionConnection']['edges'] => {
      // Return parent edges if available, otherwise return empty array
      // Empty array is valid for [NftCollectionEdge!]! (required array can be empty)
      return (parent?.edges ?? []) as ResolversParentTypes['NftCollectionConnection']['edges']
    },
  },
}

