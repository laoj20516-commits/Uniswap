/**
 * Typed Apollo `QueryResult` test doubles for hook/context mocks.
 *
 * @module test-utils/apolloQueryTestDoubles
 */
import {
  NetworkStatus,
  type ApolloClient,
  type ApolloQueryResult,
  type ObservableQuery,
  type OperationVariables,
} from '@apollo/client'
import type { QueryResult } from '@apollo/client/react/types/types'

function createApolloQueryMethodStubs<TData, TVariables extends OperationVariables>(): Pick<
  QueryResult<TData, TVariables>,
  | 'refetch'
  | 'reobserve'
  | 'fetchMore'
  | 'subscribeToMore'
  | 'updateQuery'
  | 'startPolling'
  | 'stopPolling'
> {
  return {
    refetch: jest.fn() as QueryResult<TData, TVariables>['refetch'],
    reobserve: jest.fn() as QueryResult<TData, TVariables>['reobserve'],
    fetchMore: jest.fn() as QueryResult<TData, TVariables>['fetchMore'],
    subscribeToMore: jest.fn(() => () => {}) as QueryResult<TData, TVariables>['subscribeToMore'],
    updateQuery: jest.fn() as QueryResult<TData, TVariables>['updateQuery'],
    startPolling: jest.fn() as QueryResult<TData, TVariables>['startPolling'],
    stopPolling: jest.fn() as QueryResult<TData, TVariables>['stopPolling'],
  }
}

/**
 * Success-shaped `QueryResult` for tests that read `data` (and optionally `loading` / `networkStatus`).
 */
export function createMockApolloQuerySuccess<TData, TVariables extends OperationVariables = OperationVariables>(
  data: TData,
  networkStatus: NetworkStatus = NetworkStatus.ready,
): QueryResult<TData, TVariables> {
  const apolloResult: ApolloQueryResult<TData> = {
    data,
    loading: false,
    networkStatus,
  }

  return {
    ...createApolloQueryMethodStubs<TData, TVariables>(),
    client: {} as ApolloClient<object>,
    observable: {} as ObservableQuery<TData, TVariables>,
    data,
    previousData: undefined,
    error: undefined,
    loading: false,
    networkStatus,
    called: true,
    variables: undefined,
    refetch: jest.fn().mockResolvedValue(apolloResult) as QueryResult<TData, TVariables>['refetch'],
  }
}

/** Skipped / not-yet-called hook shape: `data` unset, `called: false` (matches Apollo `skip` / idle). */
export function createMockApolloQueryWithoutData<
  TData,
  TVariables extends OperationVariables = OperationVariables,
>(): QueryResult<TData, TVariables> {
  return {
    ...createApolloQueryMethodStubs<TData, TVariables>(),
    client: {} as ApolloClient<object>,
    observable: {} as ObservableQuery<TData, TVariables>,
    data: undefined,
    previousData: undefined,
    error: undefined,
    loading: false,
    networkStatus: NetworkStatus.ready,
    called: false,
    variables: undefined,
    refetch: jest.fn() as QueryResult<TData, TVariables>['refetch'],
  }
}

/** In-flight query: `loading: true`, optional partial/previous `data` (matches Apollo `NetworkStatus.loading`). */
export function createMockApolloQueryLoading<TData, TVariables extends OperationVariables = OperationVariables>(
  data?: TData,
): QueryResult<TData, TVariables> {
  return {
    ...createApolloQueryMethodStubs<TData, TVariables>(),
    client: {} as ApolloClient<object>,
    observable: {} as ObservableQuery<TData, TVariables>,
    data,
    previousData: undefined,
    error: undefined,
    loading: true,
    networkStatus: NetworkStatus.loading,
    called: true,
    variables: undefined,
    refetch: jest.fn() as QueryResult<TData, TVariables>['refetch'],
  }
}

/**
 * `ApolloClient.query` / promise result shape (`ApolloQueryResult`), not the React hook `QueryResult`.
 */
export function createMockApolloClientQueryResult<TData>(
  data: TData,
  networkStatus: NetworkStatus = NetworkStatus.ready,
): ApolloQueryResult<TData> {
  return {
    data,
    loading: false,
    networkStatus,
  }
}
