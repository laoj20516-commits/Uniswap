/**
 * Typed Apollo doubles for fee-tier distribution GraphQL hooks.
 *
 * @module test-utils/feeTierDistributionQueryTestDoubles
 */
import { NetworkStatus } from '@apollo/client'
import type {
  FeeTierDistributionQuery,
  FeeTierDistributionQueryVariables,
  IsV3SubgraphStaleQuery,
  IsV3SubgraphStaleQueryVariables,
  useFeeTierDistributionQuery,
  useIsV3SubgraphStaleQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { createMockApolloQuerySuccess } from 'test-utils/apolloQueryTestDoubles'

export type MockFeeTierDistributionQueryResult = ReturnType<typeof useFeeTierDistributionQuery>
export type MockIsV3SubgraphStaleQueryResult = ReturnType<typeof useIsV3SubgraphStaleQuery>

export type MockV3PoolForTokenPair = NonNullable<
  FeeTierDistributionQuery['v3PoolsForTokenPair']
>[number]

export function createMockFeeTierDistributionQuerySuccess(
  v3PoolsForTokenPair: MockV3PoolForTokenPair[],
  options?: { loading?: boolean },
): MockFeeTierDistributionQueryResult {
  const data: FeeTierDistributionQuery = {
    __typename: 'Query',
    v3PoolsForTokenPair,
  }

  if (options?.loading) {
    return {
      ...createMockApolloQuerySuccess<FeeTierDistributionQuery, FeeTierDistributionQueryVariables>(
        data,
        NetworkStatus.loading,
      ),
      loading: true,
      data: undefined,
    }
  }

  return createMockApolloQuerySuccess<FeeTierDistributionQuery, FeeTierDistributionQueryVariables>(
    data,
  )
}

export function createMockIsV3SubgraphStaleQuerySuccess(
  isV3SubgraphStale = false,
): MockIsV3SubgraphStaleQueryResult {
  const data: IsV3SubgraphStaleQuery = {
    __typename: 'Query',
    isV3SubgraphStale,
  }

  return createMockApolloQuerySuccess<IsV3SubgraphStaleQuery, IsV3SubgraphStaleQueryVariables>(
    data,
  )
}
