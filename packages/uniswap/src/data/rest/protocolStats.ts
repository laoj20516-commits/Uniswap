import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { protocolStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import { ProtocolStatsRequest, ProtocolStatsResponse } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { isConnectRestExploreFixtureActive } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import { fetchProtocolStatsFixture } from 'uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC ProtocolStats: protocol TVL and volume graphs.
 * Backend: ExploreStatsService (e.g. /explore.v1.ExploreStatsService/ProtocolStats).
 * @param input - ProtocolStatsRequest; chainId as string or ALL_NETWORKS (see base.ALL_NETWORKS_ARG) for aggregated data
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 * @returns UseQueryResult<ProtocolStatsResponse, ConnectError>
 *
 * **Fixture:** same as {@link useExploreStatsQuery} (`REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` + `/connect-rest-fixtures/ProtocolStats.*.json`).
 */
export function useProtocolStatsQuery(
  input?: PartialMessage<ProtocolStatsRequest>,
  enabled = true,
): UseQueryResult<ProtocolStatsResponse, ConnectError> {
  const fixtureActive = isConnectRestExploreFixtureActive()
  const chainKey = input?.chainId ?? ''
  const liveEnabled = restQueryEnabled(input, enabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'ProtocolStats', chainKey],
    queryFn: () => fetchProtocolStatsFixture(input?.chainId),
    enabled: fixtureActive && liveEnabled,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  })

  const liveQuery = useConnectQuery(protocolStats, input, {
    transport: uniswapGetTransport,
    enabled: !fixtureActive && liveEnabled,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (fixtureActive ? fixtureQuery : liveQuery) as UseQueryResult<ProtocolStatsResponse, ConnectError>
}
