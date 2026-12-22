import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { getPosition } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetPositionRequest, GetPositionResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { poolsFixtureBasenameGetPosition } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import { fetchGetPositionFixtureByBasename } from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import {
  requirePoolsFixtureBasename,
  usePoolsRestFixtureBranch,
} from 'uniswap/src/data/rest/restFixtureBranch'
import { useGetPositionE2eTrace } from 'uniswap/src/data/rest/useGetPositionE2eTrace'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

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
  const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } =
    usePoolsRestFixtureBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetPosition', basename],
    queryFn: () => fetchGetPositionFixtureByBasename(requirePoolsFixtureBasename(basename)),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
  })

  const liveQuery = useConnectQuery(getPosition, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  const missingFixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetPosition', 'missing', basename],
    queryFn: async () => {
      throw new Error(missingFixtureMessage ?? 'Missing pools fixture file')
    },
    enabled: missingFixture,
    retry: false,
  })

  const result = (
    useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery
  ) as UseQueryResult<GetPositionResponse, ConnectError>

  useGetPositionE2eTrace({
    input,
    enabled: liveEnabled,
    branch: useFixtureBranch ? 'fixture' : missingFixture ? 'missing_fixture' : 'live',
    query: result,
  })

  return result
}
