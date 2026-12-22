import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { protocolStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import {
  ProtocolStatsRequest,
  ProtocolStatsResponse,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { fetchProtocolStatsFixture } from 'uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture'
import { useExploreRestFixtureBranch } from 'uniswap/src/data/rest/restFixtureBranch'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

/**
 * ConnectRPC ProtocolStats: protocol TVL and volume graphs.
 * Backend: ExploreStatsService (e.g. /explore.v1.ExploreStatsService/ProtocolStats).
 * @param input - ProtocolStatsRequest; chainId as string or ALL_NETWORKS (see base.ALL_NETWORKS_ARG) for aggregated data
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 * @returns UseQueryResult<ProtocolStatsResponse, ConnectError>
 *
 * **Fixture:** same as {@link useExploreStatsQuery} (`REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` + `/connect-rest-fixtures/ProtocolStats.*.json`).
 * **`chainId === ALL_NETWORKS`:** 与 {@link useExploreStatsQuery} 相同：有 `ProtocolStats.ALL_NETWORKS.json` 则走 fixture，否则 live；可选 `REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS`。
 */
export function useProtocolStatsQuery(
  input?: PartialMessage<ProtocolStatsRequest>,
  enabled = true,
): UseQueryResult<ProtocolStatsResponse, ConnectError> {
  const chainKey = input?.chainId ?? ''
  const chainIdForFixture =
    input?.chainId !== undefined && input.chainId !== null ? String(input.chainId) : undefined
  const liveEnabled = restQueryEnabled(input, enabled)
  const { useFixtureBranch, useLiveBranch } = useExploreRestFixtureBranch(
    chainIdForFixture,
    liveEnabled,
  )

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'ProtocolStats', chainKey],
    queryFn: () => fetchProtocolStatsFixture(input?.chainId),
    enabled: useFixtureBranch && liveEnabled,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
  })

  const liveQuery = useConnectQuery(protocolStats, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (useFixtureBranch ? fixtureQuery : liveQuery) as UseQueryResult<
    ProtocolStatsResponse,
    ConnectError
  >
}
