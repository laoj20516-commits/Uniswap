import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { getPool } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import { GetPoolRequest, GetPoolResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { poolsFixtureBasenameGetPool } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import { fetchGetPoolFixtureByBasename } from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import {
  requirePoolsFixtureBasename,
  usePoolsRestFixtureBranch,
} from 'uniswap/src/data/rest/restFixtureBranch'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

/**
 * ConnectRPC GetPool: single V3/V4 pool by chainId, poolId, protocolVersion (proto enum number or JSON name).
 * Backend: /v2/pools.v1.PoolsService/GetPool
 * @param input - GetPoolRequest
 * @param enabled - whether the query is enabled (default true)
 *
 * **Fixture:** hash of `GetPoolRequest.toJson(input)` + `_fixture-index.json`.
 */
export function useGetPoolQuery(
  input?: PartialMessage<GetPoolRequest>,
  enabled = true,
): UseQueryResult<GetPoolResponse, ConnectError> {
  const liveEnabled = restQueryEnabled(input, enabled)
  const basename = poolsFixtureBasenameGetPool(input)
  const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } =
    usePoolsRestFixtureBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetPool', basename],
    queryFn: () => fetchGetPoolFixtureByBasename(requirePoolsFixtureBasename(basename)),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
  })

  const liveQuery = useConnectQuery(getPool, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  const missingFixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'GetPool', 'missing', basename],
    queryFn: async () => {
      throw new Error(missingFixtureMessage ?? 'Missing pools fixture file')
    },
    enabled: missingFixture,
    retry: false,
  })

  return (
    useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery
  ) as UseQueryResult<GetPoolResponse, ConnectError>
}
