import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery } from '@connectrpc/connect-query'
import { UseQueryResult } from '@tanstack/react-query'
import { getPair } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetPairRequest, GetPairResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/* eslint-disable import/no-unused-modules -- GetPair kept for when backend data is fresh; use with retry: false */
/**
 * ConnectRPC GetPair: get pair reserves (V2 Pair) by chainId and pairAddress.
 * Backend: /v2/pools.v1.PoolsService/GetPair
 * Note: Endpoint may return stale data (e.g. dependent amount); use with caution until backend is updated.
 * @param input - GetPairRequest (chainId, pairAddress)
 * @param enabled - whether the query is enabled (default true)
 */
export function useGetPair(
  input?: PartialMessage<GetPairRequest>,
  enabled = true,
): UseQueryResult<GetPairResponse, ConnectError> {
  return useQuery(getPair, input, {
    transport: uniswapGetTransport,
    enabled: restQueryEnabled(input, enabled),
    retry: false,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })
}
