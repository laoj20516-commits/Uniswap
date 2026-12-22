import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { exploreStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import {
  ExploreStatsRequest,
  ExploreStatsResponse,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { fetchExploreStatsFixture } from 'uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture'
import { useExploreRestFixtureBranch } from 'uniswap/src/data/rest/restFixtureBranch'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

/**
 * ConnectRPC ExploreStats: top tokens and top pools.
 * Backend: ExploreStatsService (e.g. /explore.v1.ExploreStatsService/ExploreStats).
 * @param input - ExploreStatsRequest; chainId as string or ALL_NETWORKS (see base.ALL_NETWORKS_ARG) for aggregated data
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 * @returns UseQueryResult<ExploreStatsResponse, ConnectError>
 *
 * **Fixture:** `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE=true` + JSON under `/connect-rest-fixtures/` (see `fixtures/README-connect-rest-fixtures.md`).
 * **`chainId === ALL_NETWORKS`:** 当 fixture 模式开启时仍可走磁盘（若存在 `ExploreStats.ALL_NETWORKS.json`）；体积大时可设 `REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS` 映射到 `*.chain1.json`（见 `connectRestFixtureEnv`）。
 */
export function useExploreStatsQuery(
  input?: PartialMessage<ExploreStatsRequest>,
  enabled = true,
): UseQueryResult<ExploreStatsResponse, ConnectError> {
  const chainKey = input?.chainId ?? ''
  const chainIdForFixture =
    input?.chainId !== undefined && input.chainId !== null ? String(input.chainId) : undefined
  const liveEnabled = restQueryEnabled(input, enabled)
  const { useFixtureBranch, useLiveBranch } = useExploreRestFixtureBranch(
    chainIdForFixture,
    liveEnabled,
  )

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'ExploreStats', chainKey],
    queryFn: () => fetchExploreStatsFixture(input?.chainId),
    enabled: useFixtureBranch && liveEnabled,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
  })

  const liveQuery = useConnectQuery(exploreStats, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (useFixtureBranch ? fixtureQuery : liveQuery) as UseQueryResult<
    ExploreStatsResponse,
    ConnectError
  >
}
