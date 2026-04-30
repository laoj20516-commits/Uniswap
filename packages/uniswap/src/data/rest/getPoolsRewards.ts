import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { getRewards } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetRewardsRequest, GetRewardsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { poolsFixtureBasenameGetRewards } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import { fetchGetRewardsFixtureByBasename } from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import { usePoolsFixtureQueryBranch } from 'uniswap/src/data/rest/fixtures/usePoolsFixtureQueryBranch'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC GetRewards: fetch pool rewards for wallet and/or chains.
 * Backend: /v2/pools.v1.PoolsService/GetRewards
 * @param input - GetRewardsRequest (walletAddress, chainIds, reload)
 * @param enabled - whether the query is enabled (default true)
 *
 * **Fixture:** hash of `GetRewardsRequest.toJson(input)` + index entry for that basename.
 */
export function useGetPoolsRewards(
  input?: PartialMessage<GetRewardsRequest>,
  enabled = true,
): UseQueryResult<GetRewardsResponse, ConnectError> {
  const liveEnabled = restQueryEnabled(input, enabled)
  const basename = poolsFixtureBasenameGetRewards(input)
  const { useFixtureBranch, useLiveBranch } = usePoolsFixtureQueryBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetRewards', basename],
    queryFn: () => fetchGetRewardsFixtureByBasename(basename!),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  })

  const liveQuery = useConnectQuery(getRewards, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (useFixtureBranch ? fixtureQuery : liveQuery) as UseQueryResult<GetRewardsResponse, ConnectError>
}
