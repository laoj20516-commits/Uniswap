import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery } from '@connectrpc/connect-query'
import { UseQueryResult } from '@tanstack/react-query'
import { exploreStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import { ExploreStatsRequest, ExploreStatsResponse } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC ExploreStats: top tokens and top pools.
 * Backend: ExploreStatsService (e.g. /explore.v1.ExploreStatsService/ExploreStats).
 * @param input - ExploreStatsRequest; chainId as string or ALL_NETWORKS (see base.ALL_NETWORKS_ARG) for aggregated data
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 * @returns UseQueryResult<ExploreStatsResponse, ConnectError>
 */
export function useExploreStatsQuery(
  input?: PartialMessage<ExploreStatsRequest>,
  enabled = true,
): UseQueryResult<ExploreStatsResponse, ConnectError> {
  return useQuery(exploreStats, input, {
    transport: uniswapGetTransport,
    enabled: restQueryEnabled(input, enabled),
    // timeoutMs → Connect-Timeout-Ms；base 拦截器再镜像 Connect-Timeout，与代理/CORS 一致
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })
}
