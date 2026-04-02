import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery } from '@connectrpc/connect-query'
import { UseQueryResult } from '@tanstack/react-query'
import { getPosition } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetPositionRequest, GetPositionResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC GetPosition: fetch a single position by chainId, protocolVersion, pairAddress, owner.
 * Backend requires owner (address); other fields per GetPositionRequest.
 * @param input - GetPositionRequest (chainId, protocolVersion, pairAddress, owner, etc.)
 * @param enabled - whether the query is enabled (default true)
 */
export function useGetPositionQuery(
  input?: PartialMessage<GetPositionRequest>,
  enabled = true,
): UseQueryResult<GetPositionResponse, ConnectError> {
  return useQuery(getPosition, input, {
    transport: uniswapGetTransport,
    enabled: restQueryEnabled(input, enabled),
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })
}
