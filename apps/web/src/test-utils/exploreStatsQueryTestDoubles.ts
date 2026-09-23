/**
 * Typed doubles for `useExploreStatsQuery` (`uniswap/src/data/rest/exploreStats`).
 *
 * @module test-utils/exploreStatsQueryTestDoubles
 */
import { ConnectError } from '@connectrpc/connect'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ExploreStatsResponse } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { createExploreStatsResponse } from 'state/explore/exploreStatsTestFixtures'
import { createMockQuerySuccess } from 'test-utils/reactQueryTestDoubles'

export type MockExploreStatsQueryResult = UseQueryResult<ExploreStatsResponse, ConnectError>

export function createMockExploreStatsQuerySuccess(
  data: ExploreStatsResponse = createExploreStatsResponse(),
  refetch?: jest.Mock,
): MockExploreStatsQueryResult {
  return createMockQuerySuccess<ExploreStatsResponse, ConnectError>(data, refetch)
}
