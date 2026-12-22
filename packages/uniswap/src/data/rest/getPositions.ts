import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import type { ConnectQueryKey } from '@connectrpc/connect-query'
import {
  createInfiniteQueryOptions,
  createQueryOptions,
  disableQuery,
  useQuery as useConnectQuery,
} from '@connectrpc/connect-query'
import { Pair } from '@laotl5342/v2-sdk'
import {
  InfiniteData,
  type QueryFunction,
  type UseInfiniteQueryResult,
  type UseQueryResult,
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
} from '@tanstack/react-query'
import {
  getPosition,
  listPositions,
} from '@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery'
import {
  GetPositionRequest,
  GetPositionResponse,
  ListPositionsRequest,
  ListPositionsResponse,
} from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { useMemo } from 'react'
import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import {
  poolsFixtureBasenameGetPosition,
  poolsFixtureBasenameListPositions,
} from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire'
import {
  fetchGetPositionFixtureByBasename,
  fetchListPositionsFixtureByBasename,
} from 'uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture'
import {
  requirePoolsFixtureBasename,
  usePoolsRestFixtureBranch,
  useRestFixtureIndexState,
} from 'uniswap/src/data/rest/restFixtureBranch'
import { useListPositionsE2eTrace } from 'uniswap/src/data/rest/useListPositionsE2eTrace'
import { SerializedToken } from 'uniswap/src/features/tokens/slice/types'
import { deserializeToken } from 'uniswap/src/utils/currency'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

/**
 * Options bundle from `createQueryOptions(getPosition, …)` — `queryFn` is keyed on
 * {@link ConnectQueryKey}, not the default TanStack {@link QueryKey}, so we type it explicitly
 * instead of widening to TanStack’s default `QueryKey` (that forces a `queryFn` that is too wide and breaks assignability).
 */
type ConnectGetPositionQueryOptions = {
  queryKey: ConnectQueryKey<GetPositionRequest>
  queryFn: QueryFunction<GetPositionResponse, ConnectQueryKey<GetPositionRequest>>
  enabled?: boolean
}

type GetPositionFixtureOkQueryKey = readonly ['connectRestFixture', 'pools', 'GetPosition', string]

type GetPositionFixtureMissingQueryKey = readonly [
  'connectRestFixture',
  'pools',
  'GetPosition',
  'missing',
  string | null,
  string,
  string,
]

type GetPositionFixtureOkQueryOptions = {
  queryKey: GetPositionFixtureOkQueryKey
  queryFn: QueryFunction<GetPositionResponse, GetPositionFixtureOkQueryKey>
  staleTime: number
  gcTime: number
  retry: boolean
  enabled: boolean
}

type GetPositionFixtureMissingQueryOptions = {
  queryKey: GetPositionFixtureMissingQueryKey
  queryFn: QueryFunction<GetPositionResponse, GetPositionFixtureMissingQueryKey>
  retry: boolean
  enabled: boolean
}

type GetPositionFixtureQueryOptions =
  | GetPositionFixtureOkQueryOptions
  | GetPositionFixtureMissingQueryOptions

type GetPositionForPairQueryOptions =
  | ConnectGetPositionQueryOptions
  | GetPositionFixtureQueryOptions

function hasValidAddress(input?: PartialMessage<ListPositionsRequest>): boolean {
  return typeof input?.address === 'string' && input.address.trim().length > 0
}

function getPositionFixtureOrMissingQuery(
  chainId: string,
  pairAddress: string,
  account: string | undefined,
  basename: string | null,
  inIndex: boolean,
  fixtureActive: boolean,
  isReady: boolean,
  liveOptsEnabled: boolean,
): GetPositionFixtureQueryOptions | null {
  const useFixture = !!account && fixtureActive && isReady && inIndex && liveOptsEnabled

  if (useFixture && basename) {
    const out: GetPositionFixtureOkQueryOptions = {
      queryKey: ['connectRestFixture', 'pools', 'GetPosition', basename],
      queryFn: (): Promise<GetPositionResponse> => fetchGetPositionFixtureByBasename(basename),
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
      retry: false,
      enabled: true,
    }
    return out
  }

  if (!!account && fixtureActive && isReady && (!basename || !inIndex)) {
    const out: GetPositionFixtureMissingQueryOptions = {
      queryKey: [
        'connectRestFixture',
        'pools',
        'GetPosition',
        'missing',
        basename,
        chainId,
        pairAddress,
      ],
      queryFn: async (): Promise<never> => {
        throw new Error(
          `Missing pools fixture file in _fixture-index.json: ${basename ?? '(empty basename)'}`,
        )
      },
      retry: false,
      enabled: true,
    }
    return out
  }

  return null
}

function buildPositionQueryForOwnedPair(
  chainId: string,
  pair: { token0: SerializedToken; token1: SerializedToken } | undefined,
  account: string | undefined,
  fixtureActive: boolean,
  isReady: boolean,
  fixtureFiles: string[],
): GetPositionForPairQueryOptions | undefined {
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

  const liveOpts = createQueryOptions(getPosition, input, {
    transport: uniswapGetTransport,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  if (input === disableQuery) {
    return liveOpts
  }

  const basename = poolsFixtureBasenameGetPosition(input)
  const inIndex = !!(basename && fixtureFiles.includes(basename))
  const fixtureOrMissing = getPositionFixtureOrMissingQuery(
    chainId,
    pairAddress,
    account,
    basename,
    inIndex,
    fixtureActive,
    isReady,
    liveOpts.enabled !== false,
  )
  if (fixtureOrMissing) {
    return fixtureOrMissing
  }

  const liveEnabledForPair =
    liveOpts.enabled !== false && (!fixtureActive || (isReady && (!basename || !inIndex)))

  const merged: ConnectGetPositionQueryOptions = {
    ...liveOpts,
    enabled: liveEnabledForPair,
  }
  return merged
}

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
  const liveEnabled = restQueryEnabled(input, !disabled) && hasValidAddress(input)
  const basename = poolsFixtureBasenameListPositions(input)
  const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } =
    usePoolsRestFixtureBranch(basename, liveEnabled)

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'ListPositions', basename],
    queryFn: () => fetchListPositionsFixtureByBasename(requirePoolsFixtureBasename(basename)),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
    placeholderData: keepPreviousData,
  })

  const liveQuery = useConnectQuery(listPositions, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    placeholderData: keepPreviousData,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  const missingFixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'pools', 'ListPositions', 'missing', basename],
    queryFn: async () => {
      throw new Error(missingFixtureMessage ?? 'Missing pools fixture file')
    },
    enabled: missingFixture,
    retry: false,
  })

  const result = (
    useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery
  ) as UseQueryResult<ListPositionsResponse, ConnectError>

  useListPositionsE2eTrace({
    input,
    enabled: liveEnabled,
    branch: useFixtureBranch ? 'fixture' : missingFixture ? 'missing_fixture' : 'live',
    query: result,
  })

  return result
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
  const { fixtureActive, isReady, fixtureFiles } = useRestFixtureIndexState()
  const liveEnabled = restQueryEnabled(input, !disabled) && hasValidAddress(input)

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
      if (fixtureActive && isReady && bn && fixtureFiles.includes(bn)) {
        return fetchListPositionsFixtureByBasename(bn)
      }
      if (fixtureActive && isReady) {
        throw new Error(
          `Missing pools fixture file in _fixture-index.json: ${bn ?? '(empty basename)'}`,
        )
      }
      const liveQueryFn = baseOpts.queryFn
      if (!liveQueryFn) {
        throw new Error('ListPositions infinite query: connect-query did not provide queryFn')
      }
      return liveQueryFn(ctx)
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
  const { fixtureActive, isReady, fixtureFiles } = useRestFixtureIndexState()

  const positionsQueryOptions = useMemo((): GetPositionForPairQueryOptions[] => {
    return Object.keys(serializedPairs || {})
      .flatMap((chainId) => {
        const pairsForChain = serializedPairs[Number(chainId)]
        if (!pairsForChain) {
          return []
        }
        return Object.keys(pairsForChain).map((pairId) =>
          buildPositionQueryForOwnedPair(
            chainId,
            pairsForChain[pairId],
            account,
            fixtureActive,
            isReady,
            fixtureFiles,
          ),
        )
      })
      .filter(isDefined)
  }, [serializedPairs, account, fixtureActive, isReady, fixtureFiles])

  return useQueries({
    queries: positionsQueryOptions,
  })
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined
}
