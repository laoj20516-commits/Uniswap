/**
 * Network Fee Resolver
 *
 * Resolves NetworkFee type as defined in schema.ts:
 *   type NetworkFee {
 *     quantity: String
 *     tokenSymbol: String
 *     tokenAddress: String
 *     tokenChain: String
 *   }
 *
 * Parent is the NetworkFee object (e.g. from OnRampTransfer.networkFee).
 * Resolver signature aligned with FeeDataResolver / MutationResolver: (parent, args, context, info?).
 */

import type { GraphQLResolveInfo } from 'graphql'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Maybe } from '../../types/graphql.js'
import type { GraphQLContext } from '../server.js'

export const NetworkFeeResolvers = {
  NetworkFee: {
    /**
     * Resolve NetworkFee.quantity field
     * Schema: quantity: String (optional)
     */
    quantity: (
      parent: Maybe<ResolversParentTypes['NetworkFee']>,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): Maybe<string> => {
      if (!parent) {return undefined}
      return parent.quantity ?? undefined
    },

    /**
     * Resolve NetworkFee.tokenSymbol field
     * Schema: tokenSymbol: String (optional)
     */
    tokenSymbol: (
      parent: Maybe<ResolversParentTypes['NetworkFee']>,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): Maybe<string> => {
      if (!parent) {return undefined}
      return parent.tokenSymbol ?? undefined
    },

    /**
     * Resolve NetworkFee.tokenAddress field
     * Schema: tokenAddress: String (optional)
     */
    tokenAddress: (
      parent: Maybe<ResolversParentTypes['NetworkFee']>,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): Maybe<string> => {
      if (!parent) {return undefined}
      return parent.tokenAddress ?? undefined
    },

    /**
     * Resolve NetworkFee.tokenChain field
     * Schema: tokenChain: String (optional)
     */
    tokenChain: (
      parent: Maybe<ResolversParentTypes['NetworkFee']>,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): Maybe<string> => {
      if (!parent) {return undefined}
      return parent.tokenChain ?? undefined
    },
  },
}

