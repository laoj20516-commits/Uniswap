import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { getRewards } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetRewardsRequest, GetRewardsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { poolsFixtureBasenameGetRewards } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import { fetchGetRewardsFixtureByBasename } from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import {
  requirePoolsFixtureBasename,
  usePoolsRestFixtureBranch,
} from 'uniswap/src/data/rest/restFixtureBranch'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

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
  const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } =
    usePoolsRestFixtureBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetRewards', basename],
    queryFn: () => fetchGetRewardsFixtureByBasename(requirePoolsFixtureBasename(basename)),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
  })

  const liveQuery = useConnectQuery(getRewards, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  const missingFixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetRewards', 'missing', basename],
    queryFn: async () => {
      throw new Error(missingFixtureMessage ?? 'Missing pools fixture file')
    },
    enabled: missingFixture,
    retry: false,
  })

  return (
    useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery
  ) as UseQueryResult<GetRewardsResponse, ConnectError>
}
