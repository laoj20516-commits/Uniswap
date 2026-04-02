import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery } from '@connectrpc/connect-query'
import { UseQueryResult } from '@tanstack/react-query'
import { protocolStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import { ProtocolStatsRequest, ProtocolStatsResponse } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC ProtocolStats: protocol TVL and volume graphs.
 * Backend: ExploreStatsService (e.g. /explore.v1.ExploreStatsService/ProtocolStats).
 * @param input - ProtocolStatsRequest; chainId as string or ALL_NETWORKS (see base.ALL_NETWORKS_ARG) for aggregated data
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 * @returns UseQueryResult<ProtocolStatsResponse, ConnectError>
 */
export function useProtocolStatsQuery(
  input?: PartialMessage<ProtocolStatsRequest>,
  enabled = true,
): UseQueryResult<ProtocolStatsResponse, ConnectError> {
  return useQuery(protocolStats, input, {
    transport: uniswapGetTransport,
    enabled: restQueryEnabled(input, enabled),
    // 与 exploreStats、setupProxy 长超时对齐（全量协议图等可能较慢）
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })
}
