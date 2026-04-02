import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery } from '@connectrpc/connect-query'
import { UseQueryResult } from '@tanstack/react-query'
import { getRewards } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetRewardsRequest, GetRewardsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC GetRewards: fetch pool rewards for wallet and/or chains.
 * Backend: /v2/pools.v1.PoolsService/GetRewards
 * @param input - GetRewardsRequest (walletAddress, chainIds, reload)
 * @param enabled - whether the query is enabled (default true)
 */
export function useGetPoolsRewards(
  input?: PartialMessage<GetRewardsRequest>,
  enabled = true,
): UseQueryResult<GetRewardsResponse, ConnectError> {
  return useQuery(getRewards, input, {
    transport: uniswapGetTransport,
    enabled: restQueryEnabled(input, enabled),
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })
}
