import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { createQueryOptions, createInfiniteQueryOptions, disableQuery, useQuery as useConnectQuery } from '@connectrpc/connect-query'
import {
  InfiniteData,
  type QueryKey,
  type UseInfiniteQueryResult,
  type UseQueryOptions,
  type UseQueryResult,
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
} from '@tanstack/react-query'
import { getPosition, listPositions } from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import {
  GetPositionResponse,
  ListPositionsRequest,
  ListPositionsResponse,
} from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Pair } from '@laotl5342/v2-sdk'
import { useMemo } from 'react'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { poolsFixtureBasenameGetPosition, poolsFixtureBasenameListPositions } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import {
  fetchGetPositionFixtureByBasename,
  fetchListPositionsFixtureByBasename,
} from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import { isConnectRestExploreFixtureActive } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import {
  coerceConnectRestFixtureFileList,
  useConnectRestFixtureFileIndex,
} from 'uniswap/src/data/rest/fixtures/useConnectRestFixtureFileIndex'
import { usePoolsFixtureQueryBranch } from 'uniswap/src/data/rest/fixtures/usePoolsFixtureQueryBranch'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'
import { SerializedToken } from 'uniswap/src/features/tokens/slice/types'
import { deserializeToken } from 'uniswap/src/utils/currency'

/**
 * ConnectRPC ListPositions: list all positions for an owner (address).
 * Backend: /v2/pools.v1.PoolsService/ListPositions (requires request.address).
 * @param input - ListPositionsRequest (address, chainIds, protocolVersions, pageSize, pageToken, ...)
 * @param disabled - when true, query is disabled (default false). Enabled when input present and !disabled (restQueryEnabled).
 *
 * **Fixture:** hash of `ListPositionsRequest.toJson(input)` + `_fixture-index.json`.
 */
export function useGetPositionsQuery(
  input?: PartialMessage<ListPositionsRequest>,
  disabled?: boolean,
): UseQueryResult<ListPositionsResponse, ConnectError> {
  const liveEnabled = restQueryEnabled(input, !disabled)
  const basename = poolsFixtureBasenameListPositions(input)
  const { useFixtureBranch, useLiveBranch } = usePoolsFixtureQueryBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'ListPositions', basename],
    queryFn: () => fetchListPositionsFixtureByBasename(basename!),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    placeholderData: keepPreviousData,
  })

  const liveQuery = useConnectQuery(listPositions, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    placeholderData: keepPreviousData,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (useFixtureBranch ? fixtureQuery : liveQuery) as UseQueryResult<ListPositionsResponse, ConnectError>
}

/**
 * ConnectRPC ListPositions with infinite pagination (pageToken).
 * Backend: /v2/pools.v1.PoolsService/ListPositions
 * @param input - ListPositionsRequest with pageToken for next page
 * @param disabled - when true, query is disabled (default false). Enabled when input present and !disabled (restQueryEnabled).
 *
 * **Fixture:** per-page: `ListPositionsRequest.toJson({ ...input, pageToken })` must have a matching JSON file in the index.
 * Backend `nextPageToken` is stable `page_0_<nextSkip>` (see `listPositionsService`); manifest page-2 rows use the same string as page-1 `nextPageToken`.
 */
export function useGetPositionsInfiniteQuery(
  input: PartialMessage<ListPositionsRequest> & { pageToken: string },
  disabled?: boolean,
): UseInfiniteQueryResult<InfiniteData<ListPositionsResponse>, ConnectError> {
  const fixtureActive = isConnectRestExploreFixtureActive()
  const { isReady, files } = useConnectRestFixtureFileIndex()
  const liveEnabled = restQueryEnabled(input, !disabled)

  const baseOpts = createInfiniteQueryOptions(listPositions, input, {
    transport: uniswapGetTransport,
    pageParamKey: 'pageToken',
    getNextPageParam: (lastPage) => lastPage.nextPageToken,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  const baseEnabled = baseOpts.enabled !== false && liveEnabled && (!fixtureActive || isReady)

  return useInfiniteQuery({
    ...baseOpts,
    enabled: baseEnabled,
    queryFn: async (ctx) => {
      const combined: PartialMessage<ListPositionsRequest> = {
        ...input,
        pageToken: ctx.pageParam as string,
      }
      const bn = poolsFixtureBasenameListPositions(combined)
      if (fixtureActive && isReady && bn && coerceConnectRestFixtureFileList(files).includes(bn)) {
        return fetchListPositionsFixtureByBasename(bn)
      }
      return baseOpts.queryFn!(ctx)
    },
    placeholderData: keepPreviousData,
  }) as UseInfiniteQueryResult<InfiniteData<ListPositionsResponse>, ConnectError>
}

/**
 * ConnectRPC GetPosition per pair: batch fetch position for each (chainId, pair) for one owner.
 * Backend: /v2/pools.v1.PoolsService/GetPosition. Queries are disabled when account is undefined.
 * @param serializedPairs - map chainId -> pairId -> { token0, token1 }
 * @param account - owner address; when undefined, no GetPosition requests are sent
 *
 * **Fixture:** each sub-query uses the same hash + index rules as {@link useGetPositionQuery}.
 */
export function useGetPositionsForPairs(
  serializedPairs: {
    [chainId: number]: {
      [key: string]: { token0: SerializedToken; token1: SerializedToken }
    }
  },
  account?: string,
): UseQueryResult<GetPositionResponse, ConnectError>[] {
  const fixtureActive = isConnectRestExploreFixtureActive()
  const { isReady, files } = useConnectRestFixtureFileIndex()

  const positionsQueryOptions = useMemo(() => {
    return Object.keys(serializedPairs || {})
      .flatMap((chainId) => {
        const pairsForChain = serializedPairs[Number(chainId)]
        if (!pairsForChain) {
          return []
        }
        return Object.keys(pairsForChain).map((pairId) => {
          const pair = pairsForChain[pairId]
          if (!pair) {
            return undefined
          }
          const [token0, token1] = [deserializeToken(pair.token0), deserializeToken(pair.token1)]
          const pairAddress = Pair.getAddress(token0, token1)
          const input =
            account != null && account !== ''
              ? {
                  chainId: Number(chainId),
                  protocolVersion: ProtocolVersion.V2,
                  pairAddress,
                  owner: account,
                }
              : disableQuery

          const liveOpts = createQueryOptions(
            getPosition,
            input,
            {
              transport: uniswapGetTransport,
              callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
            },
          )

          if (input === disableQuery) {
            return liveOpts
          }

          const basename = poolsFixtureBasenameGetPosition(input)
          const inIndex = !!(basename && coerceConnectRestFixtureFileList(files).includes(basename))
          const useFixture =
            !!account && fixtureActive && isReady && inIndex && liveOpts.enabled !== false

          if (useFixture && basename) {
            return {
              queryKey: ['connectRestFixture', 'pools', 'GetPosition', basename],
              queryFn: () => fetchGetPositionFixtureByBasename(basename),
              staleTime: Number.POSITIVE_INFINITY,
              gcTime: Number.POSITIVE_INFINITY,
              retry: false,
              enabled: true,
            }
          }

          const liveEnabledForPair =
            liveOpts.enabled !== false &&
            (!fixtureActive || (isReady && (!basename || !inIndex)))

          return {
            ...liveOpts,
            enabled: liveEnabledForPair,
          }
        })
      })
      .filter(isDefined)
  }, [serializedPairs, account, fixtureActive, isReady, files])

  return useQueries({
    // connect-query's QueryFunction is keyed on mutable ConnectQueryKey<T>; TanStack v5 useQueries expects readonly QueryKey.
    queries: positionsQueryOptions as UseQueryOptions<
      GetPositionResponse,
      ConnectError,
      GetPositionResponse,
      QueryKey
    >[],
  })
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined
}
