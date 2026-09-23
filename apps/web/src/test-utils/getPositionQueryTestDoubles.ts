/**
 * Typed doubles for `useGetPositionQuery` (`uniswap/src/data/rest/getPosition`).
 *
 * @module test-utils/getPositionQueryTestDoubles
 */
import { ConnectError } from '@connectrpc/connect'
import type { UseQueryResult } from '@tanstack/react-query'
import { GetPositionResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { Position } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import {
  createMockQueryError,
  createMockQueryLoading,
  createMockQuerySuccess,
} from 'test-utils/reactQueryTestDoubles'

export type MockGetPositionQueryResult = UseQueryResult<GetPositionResponse, ConnectError>

export function createMockGetPositionQueryLoading(): MockGetPositionQueryResult {
  return createMockQueryLoading<GetPositionResponse, ConnectError>()
}

export function createMockGetPositionQuerySuccess(
  data: GetPositionResponse = new GetPositionResponse(),
  refetch?: jest.Mock,
): MockGetPositionQueryResult {
  return createMockQuerySuccess<GetPositionResponse, ConnectError>(data, refetch)
}

/** Response includes a REST `Position` shell; pair with `parseRestPosition` mock for version-specific UI tests. */
export function createMockGetPositionQueryWithPosition(
  position: Position = new Position({ chainId: 1 }),
  refetch?: jest.Mock,
): MockGetPositionQueryResult {
  return createMockGetPositionQuerySuccess(new GetPositionResponse({ position }), refetch)
}

export function createMockGetPositionQueryError(
  error: ConnectError = new ConnectError('GetPosition failed'),
  refetch?: jest.Mock,
): MockGetPositionQueryResult {
  return createMockQueryError<GetPositionResponse, ConnectError>(error, refetch)
}
