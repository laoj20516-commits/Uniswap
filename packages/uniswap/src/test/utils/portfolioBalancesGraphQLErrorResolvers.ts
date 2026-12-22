import { GraphQLError } from 'graphql'
import type { Resolvers } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** Apollo mock resolvers that fail `portfolios` with a GraphQL error (balances / account list tests). */
export function portfolioBalancesGraphQLErrorResolvers(message: string): Partial<Resolvers> {
  return {
    Query: {
      portfolios: (): never => {
        throw new GraphQLError(message)
      },
    },
  }
}
