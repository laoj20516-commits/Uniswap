import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { exploreStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import { ExploreStatsRequest, ExploreStatsResponse } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { isConnectRestExploreFixtureActive } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import { fetchExploreStatsFixture } from 'uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC ExploreStats: top tokens and top pools.
 * Backend: ExploreStatsService (e.g. /explore.v1.ExploreStatsService/ExploreStats).
 * @param input - ExploreStatsRequest; chainId as string or ALL_NETWORKS (see base.ALL_NETWORKS_ARG) for aggregated data
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 * @returns UseQueryResult<ExploreStatsResponse, ConnectError>
 *
 * **Fixture:** `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE=true` + JSON under `/connect-rest-fixtures/` (see `fixtures/README-connect-rest-fixtures.md`).
 */
export function useExploreStatsQuery(
  input?: PartialMessage<ExploreStatsRequest>,
  enabled = true,
): UseQueryResult<ExploreStatsResponse, ConnectError> {
  const fixtureActive = isConnectRestExploreFixtureActive()
  const chainKey = input?.chainId ?? ''
  const liveEnabled = restQueryEnabled(input, enabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'ExploreStats', chainKey],
    queryFn: () => fetchExploreStatsFixture(input?.chainId),
    enabled: fixtureActive && liveEnabled,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  })

  const liveQuery = useConnectQuery(exploreStats, input, {
    transport: uniswapGetTransport,
    enabled: !fixtureActive && liveEnabled,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (fixtureActive ? fixtureQuery : liveQuery) as UseQueryResult<ExploreStatsResponse, ConnectError>
}
