/**
 * Typed doubles for `useGetPositionsQuery` (`uniswap/src/data/rest/getPositions`).
 *
 * @module test-utils/getPositionsQueryTestDoubles
 */
import type { ConnectError } from '@connectrpc/connect'
import { ListPositionsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import type { Position } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { useGetPositionsQuery } from 'uniswap/src/data/rest/getPositions'
import {
  createMockQueryError,
  createMockQueryLoading,
  createMockQuerySuccess,
} from 'test-utils/reactQueryTestDoubles'

export type MockGetPositionsQueryResult = ReturnType<typeof useGetPositionsQuery>

export function createMockListPositionsResponse(positions: Position[] = []): ListPositionsResponse {
  return new ListPositionsResponse({ positions })
}

export function createMockGetPositionsQueryResult(options: {
  data?: ListPositionsResponse
  isLoading?: boolean
  isError?: boolean
}): MockGetPositionsQueryResult {
  if (options.isLoading) {
    return createMockQueryLoading<ListPositionsResponse, ConnectError>()
  }
  if (options.isError) {
    return createMockQueryError<ListPositionsResponse, ConnectError>(
      new Error('mock ListPositions error') as ConnectError,
    )
  }
  if (options.data === undefined) {
    // Idle success with no payload — same fields the SUT reads (`data` / `isLoading` / `isError`).
    return createMockQuerySuccess<ListPositionsResponse | undefined, ConnectError>(
      undefined,
    ) as MockGetPositionsQueryResult
  }
  return createMockQuerySuccess<ListPositionsResponse, ConnectError>(options.data)
}
