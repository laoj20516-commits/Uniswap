import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery } from '@connectrpc/connect-query'
import { UseQueryResult } from '@tanstack/react-query'
import { listPools } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { ListPoolsRequest, ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC ListPools: list pools by chainId, token0, token1, protocolVersions, etc.
 * Backend: /v2/pools.v1.PoolsService/ListPools
 * @param input - ListPoolsRequest (chainId, token0, token1, protocolVersions, fee, pageSize, pageToken, ...)
 * @param enabled - whether the query is enabled (default true)
 */
export function useGetPoolsByTokens(
  input?: PartialMessage<ListPoolsRequest>,
  enabled = true,
): UseQueryResult<ListPoolsResponse, ConnectError> {
  return useQuery(listPools, input, {
    transport: uniswapGetTransport,
    enabled: restQueryEnabled(input, enabled),
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })
}
