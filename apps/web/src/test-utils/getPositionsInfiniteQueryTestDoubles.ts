/**
 * Typed doubles for `useGetPositionsInfiniteQuery` (`uniswap/src/data/rest/getPositions`).
 *
 * @module test-utils/getPositionsInfiniteQueryTestDoubles
 */
import { ConnectError } from '@connectrpc/connect'
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'
import { ListPositionsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import type { Position } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import {
  createMockInfiniteQueryLoading,
  createMockInfiniteQuerySuccess,
} from 'test-utils/reactQueryTestDoubles'

export type MockGetPositionsInfiniteQueryResult = UseInfiniteQueryResult<
  InfiniteData<ListPositionsResponse>,
  ConnectError
>

export function createMockGetPositionsInfiniteQuerySuccess(
  positions: Position[],
  options?: {
    hasNextPage?: boolean
    isFetching?: boolean
    fetchNextPage?: jest.Mock
    refetch?: jest.Mock
  },
): MockGetPositionsInfiniteQueryResult {
  const page = new ListPositionsResponse({
    positions,
    nextPageToken: options?.hasNextPage ? 'page_0_25' : '',
  })

  return createMockInfiniteQuerySuccess<ListPositionsResponse, string, ConnectError>(
    { pages: [page], pageParams: [''] },
    {
      hasNextPage: options?.hasNextPage,
      isFetching: options?.isFetching,
      fetchNextPage: options?.fetchNextPage,
      refetch: options?.refetch,
    },
  )
}

export function createMockGetPositionsInfiniteQueryLoading(): MockGetPositionsInfiniteQueryResult {
  return createMockInfiniteQueryLoading<ListPositionsResponse, string, ConnectError>()
}
