import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { getPosition } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetPositionRequest, GetPositionResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { poolsFixtureBasenameGetPosition } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import { fetchGetPositionFixtureByBasename } from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import { usePoolsFixtureQueryBranch } from 'uniswap/src/data/rest/fixtures/usePoolsFixtureQueryBranch'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

/**
 * ConnectRPC GetPosition: fetch a single position by chainId, protocolVersion, pairAddress, owner.
 * Backend requires owner (address); other fields per GetPositionRequest.
 * @param input - GetPositionRequest (chainId, protocolVersion, pairAddress, owner, etc.)
 * @param enabled - whether the query is enabled (default true)
 *
 * **Fixture:** hash of `GetPositionRequest.toJson(input)` + index entry.
 */
export function useGetPositionQuery(
  input?: PartialMessage<GetPositionRequest>,
  enabled = true,
): UseQueryResult<GetPositionResponse, ConnectError> {
  const liveEnabled = restQueryEnabled(input, enabled)
  const basename = poolsFixtureBasenameGetPosition(input)
  const { useFixtureBranch, useLiveBranch } = usePoolsFixtureQueryBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetPosition', basename],
    queryFn: () => fetchGetPositionFixtureByBasename(basename!),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  })

  const liveQuery = useConnectQuery(getPosition, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (useFixtureBranch ? fixtureQuery : liveQuery) as UseQueryResult<GetPositionResponse, ConnectError>
}
