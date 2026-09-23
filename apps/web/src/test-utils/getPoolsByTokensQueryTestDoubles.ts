/**
 * Typed doubles for `useGetPoolsByTokens` (`uniswap/src/data/rest/getPools`).
 *
 * @module test-utils/getPoolsByTokensQueryTestDoubles
 */
import { ConnectError } from '@connectrpc/connect'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { createMockQuerySuccess } from 'test-utils/reactQueryTestDoubles'
import type { useGetPoolsByTokens } from 'uniswap/src/data/rest/getPools'

export type MockGetPoolsByTokensQueryResult = ReturnType<typeof useGetPoolsByTokens>

export type MockListPoolSummary = {
  poolId: string
  protocolVersion: ProtocolVersion
}

export function createMockGetPoolsByTokensSuccess(
  pools: MockListPoolSummary[],
  refetch?: jest.Mock,
): MockGetPoolsByTokensQueryResult {
  const data = { pools } as ListPoolsResponse
  return createMockQuerySuccess<ListPoolsResponse, ConnectError>(data, refetch)
}

export function createMockGetPoolsByTokensEmpty(refetch?: jest.Mock): MockGetPoolsByTokensQueryResult {
  return createMockGetPoolsByTokensSuccess([], refetch)
}
