import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { listPools } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { ListPoolsRequest, ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { poolsFixtureBasenameListPools } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import { fetchListPoolsFixtureByBasename } from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import {
  requirePoolsFixtureBasename,
  usePoolsRestFixtureBranch,
} from 'uniswap/src/data/rest/restFixtureBranch'
import { useListPoolsE2eTrace } from 'uniswap/src/data/rest/useListPoolsE2eTrace'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

/**
 * ConnectRPC ListPools: list pools by chainId, token0, token1, protocolVersions, etc.
 * Backend: /v2/pools.v1.PoolsService/ListPools
 * @param input - ListPoolsRequest (chainId, token0, token1, protocolVersions, fee, pageSize, pageToken, ...)
 * @param enabled - whether the query is enabled (default true)
 *
 * **Fixture:** hash of `ListPoolsRequest.toJson(input)` + `_fixture-index.json` (see `README-connect-rest-fixtures.md`).
 */
export function useGetPoolsByTokens(
  input?: PartialMessage<ListPoolsRequest>,
  enabled = true,
): UseQueryResult<ListPoolsResponse, ConnectError> {
  const liveEnabled = restQueryEnabled(input, enabled)
  const basename = poolsFixtureBasenameListPools(input)
  const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } =
    usePoolsRestFixtureBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'ListPools', basename],
    queryFn: () => fetchListPoolsFixtureByBasename(requirePoolsFixtureBasename(basename)),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
  })

  const liveQuery = useConnectQuery(listPools, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  const missingFixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'ListPools', 'missing', basename],
    queryFn: async () => {
      throw new Error(missingFixtureMessage ?? 'Missing pools fixture file')
    },
    enabled: missingFixture,
    retry: false,
  })

  const result = (
    useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery
  ) as UseQueryResult<ListPoolsResponse, ConnectError>

  useListPoolsE2eTrace({
    input,
    enabled: liveEnabled,
    branch: useFixtureBranch ? 'fixture' : missingFixture ? 'missing_fixture' : 'live',
    query: result,
  })

  return result
}
