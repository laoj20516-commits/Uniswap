import type { QueryResult } from '@apollo/client'
import type { GqlResult } from 'uniswap/src/data/types'

/** Fields consumed from Apollo `useQuery` when building a {@link GqlResult}. */
export type ApolloQueryResultFields<T> = Pick<
  QueryResult<T>,
  'data' | 'loading' | 'networkStatus' | 'refetch' | 'error'
>

/**
 * Maps Apollo `useQuery` output to {@link GqlResult} without `as unknown as` at call sites.
 * Use when wallet/uniswap resolve duplicate `@apollo/client` types but runtime shapes match.
 */
export function toGqlResult<T>(result: ApolloQueryResultFields<T>): GqlResult<T> {
  return {
    data: result.data,
    loading: result.loading,
    networkStatus: result.networkStatus,
    refetch: result.refetch,
    error: result.error,
  }
}

/** {@link GqlResult} plus Apollo polling controls returned by some wallet portfolio hooks. */
export type GqlPollingResult<T> = GqlResult<T> &
  Pick<QueryResult<T>, 'startPolling' | 'stopPolling' | 'networkStatus' | 'refetch'>

export function toGqlPollingResult<T>(
  result: ApolloQueryResultFields<T> & Pick<QueryResult<T>, 'startPolling' | 'stopPolling'>,
): GqlPollingResult<T> {
  return {
    ...toGqlResult(result),
    startPolling: result.startPolling,
    stopPolling: result.stopPolling,
    networkStatus: result.networkStatus,
    refetch: result.refetch,
  }
}
