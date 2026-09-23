/**
 * Typed TanStack Query `UseQueryResult` test doubles for hook mocks (REST, ConnectRPC, etc.).
 * Wagmi hooks use {@link createMockWagmiQuerySuccess} in `wagmiHookTestDoubles.ts` (`UseQueryReturnType` adds `queryKey`).
 *
 * @module test-utils/reactQueryTestDoubles
 */
import type { InfiniteData, UseInfiniteQueryResult, UseQueryResult } from '@tanstack/react-query'

function createRefetchMock<TData, TError>(): UseQueryResult<TData, TError>['refetch'] {
  return jest.fn() as UseQueryResult<TData, TError>['refetch']
}

/**
 * `status: 'success'` — matches TanStack Query v5 success observer shape.
 */
export function createMockQuerySuccess<TData, TError = Error>(
  data: TData,
  refetch?: jest.Mock,
): UseQueryResult<TData, TError> {
  const now = Date.now()
  const refetchFn = (refetch ?? createRefetchMock<TData, TError>()) as UseQueryResult<TData, TError>['refetch']
  const resolved = Promise.resolve(data)

  return {
    data,
    dataUpdatedAt: now,
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false,
    isFetched: true,
    isFetchedAfterMount: true,
    isFetching: false,
    isLoading: false,
    isPending: false,
    isLoadingError: false,
    isInitialLoading: false,
    isPaused: false,
    isPlaceholderData: false,
    isRefetchError: false,
    isRefetching: false,
    isStale: false,
    isSuccess: true,
    refetch: refetchFn,
    promise: resolved,
    status: 'success',
    fetchStatus: 'idle',
  } satisfies UseQueryResult<TData, TError>
}

/**
 * First fetch in flight: `isLoading: true`, `status: 'pending'`, `fetchStatus: 'fetching'`.
 */
export function createMockQueryLoading<TData, TError = Error>(): UseQueryResult<TData, TError> {
  const pendingPromise = new Promise<TData>(() => {})

  const result: UseQueryResult<TData, TError> = {
    data: undefined,
    dataUpdatedAt: 0,
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false,
    isFetched: false,
    isFetchedAfterMount: false,
    isFetching: true,
    isLoading: true,
    isPending: true,
    isLoadingError: false,
    isInitialLoading: true,
    isPaused: false,
    isPlaceholderData: false,
    isRefetchError: false,
    isRefetching: false,
    isStale: false,
    isSuccess: false,
    refetch: createRefetchMock<TData, TError>(),
    promise: pendingPromise,
    status: 'pending',
    fetchStatus: 'fetching',
  }
  return result
}

/**
 * `status: 'error'` — failed fetch with no cached data.
 */
export function createMockQueryError<TData, TError = Error>(
  error: TError,
  refetch?: jest.Mock,
): UseQueryResult<TData, TError> {
  const now = Date.now()
  const refetchFn = (refetch ?? createRefetchMock<TData, TError>()) as UseQueryResult<TData, TError>['refetch']
  const rejected = Promise.reject(error)
  rejected.catch(() => {})

  return {
    data: undefined,
    dataUpdatedAt: 0,
    error,
    errorUpdatedAt: now,
    failureCount: 1,
    failureReason: error,
    errorUpdateCount: 1,
    isError: true,
    isFetched: true,
    isFetchedAfterMount: true,
    isFetching: false,
    isLoading: false,
    isPending: false,
    isLoadingError: true,
    isInitialLoading: false,
    isPaused: false,
    isPlaceholderData: false,
    isRefetchError: false,
    isRefetching: false,
    isStale: false,
    isSuccess: false,
    refetch: refetchFn,
    promise: rejected,
    status: 'error',
    fetchStatus: 'idle',
  } satisfies UseQueryResult<TData, TError>
}

function createInfiniteFetchMock<TPage, TPageParam, TError>(): UseInfiniteQueryResult<
  InfiniteData<TPage, TPageParam>,
  TError
>['fetchNextPage'] {
  return jest.fn() as UseInfiniteQueryResult<InfiniteData<TPage, TPageParam>, TError>['fetchNextPage']
}

function createInfiniteFetchPreviousMock<TPage, TPageParam, TError>(): UseInfiniteQueryResult<
  InfiniteData<TPage, TPageParam>,
  TError
>['fetchPreviousPage'] {
  return jest.fn() as UseInfiniteQueryResult<
    InfiniteData<TPage, TPageParam>,
    TError
  >['fetchPreviousPage']
}

/**
 * `status: 'success'` — matches TanStack Query v5 infinite observer shape.
 */
export function createMockInfiniteQuerySuccess<TPage, TPageParam = unknown, TError = Error>(
  data: InfiniteData<TPage, TPageParam>,
  options?: {
    hasNextPage?: boolean
    hasPreviousPage?: boolean
    isFetching?: boolean
    fetchNextPage?: jest.Mock
    fetchPreviousPage?: jest.Mock
    refetch?: jest.Mock
  },
): UseInfiniteQueryResult<InfiniteData<TPage, TPageParam>, TError> {
  const now = Date.now()
  const refetchFn = (options?.refetch ??
    createRefetchMock<InfiniteData<TPage, TPageParam>, TError>()) as UseInfiniteQueryResult<
    InfiniteData<TPage, TPageParam>,
    TError
  >['refetch']
  const resolved = Promise.resolve(data)

  return {
    data,
    dataUpdatedAt: now,
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false,
    isFetched: true,
    isFetchedAfterMount: true,
    isFetching: options?.isFetching ?? false,
    isLoading: false,
    isPending: false,
    isLoadingError: false,
    isInitialLoading: false,
    isPaused: false,
    isPlaceholderData: false,
    isRefetchError: false,
    isRefetching: false,
    isStale: false,
    isSuccess: true,
    refetch: refetchFn,
    promise: resolved,
    status: 'success',
    fetchStatus: 'idle',
    hasNextPage: options?.hasNextPage ?? false,
    hasPreviousPage: options?.hasPreviousPage ?? false,
    isFetchingNextPage: false,
    isFetchingPreviousPage: false,
    isFetchNextPageError: false,
    isFetchPreviousPageError: false,
    fetchNextPage: options?.fetchNextPage ?? createInfiniteFetchMock<TPage, TPageParam, TError>(),
    fetchPreviousPage:
      options?.fetchPreviousPage ?? createInfiniteFetchPreviousMock<TPage, TPageParam, TError>(),
  } satisfies UseInfiniteQueryResult<InfiniteData<TPage, TPageParam>, TError>
}

/**
 * First infinite fetch in flight — `data: undefined`, `status: 'pending'`.
 */
export function createMockInfiniteQueryLoading<TPage, TPageParam = unknown, TError = Error>(): UseInfiniteQueryResult<
  InfiniteData<TPage, TPageParam>,
  TError
> {
  const pendingPromise = new Promise<InfiniteData<TPage, TPageParam>>(() => {})

  return {
    data: undefined,
    dataUpdatedAt: 0,
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false,
    isFetched: false,
    isFetchedAfterMount: false,
    isFetching: true,
    isLoading: true,
    isPending: true,
    isLoadingError: false,
    isInitialLoading: true,
    isPaused: false,
    isPlaceholderData: false,
    isRefetchError: false,
    isRefetching: false,
    isStale: false,
    isSuccess: false,
    refetch: createRefetchMock<InfiniteData<TPage, TPageParam>, TError>(),
    promise: pendingPromise,
    status: 'pending',
    fetchStatus: 'fetching',
    hasNextPage: false,
    hasPreviousPage: false,
    isFetchingNextPage: false,
    isFetchingPreviousPage: false,
    isFetchNextPageError: false,
    isFetchPreviousPageError: false,
    fetchNextPage: createInfiniteFetchMock<TPage, TPageParam, TError>(),
    fetchPreviousPage: createInfiniteFetchPreviousMock<TPage, TPageParam, TError>(),
  } satisfies UseInfiniteQueryResult<InfiniteData<TPage, TPageParam>, TError>
}
