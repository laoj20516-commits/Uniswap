/**
 * Typed wagmi **hook return** test doubles (TanStack Query success/pending shapes, `useConnect` stubs, etc.).
 *
 * For **connector factories** used in `wagmi` config under Jest (injected / WalletConnect stubs),
 * see `test-utils/jestWagmiConnectorStub.ts` — `buildJestWagmiConnector`, `jestInjectedConnector`, etc.
 *
 * For **`jest.mock('hooks/useAccount')`** (app wrapper around wagmi), use
 * `test-utils/appAccountTestDoubles.ts` — do not cast raw wagmi objects here.
 *
 * For **`ConnectionContext`** (`ConnectionContextType` = wagmi `useConnect` + `__ctxId`), use
 * {@link createMockConnectionContext}.
 *
 * ## apps/web inventory — this module owns **B**
 * Connector instances: {@link buildJestWagmiConnector}.
 * Query / client stubs: production-shaped `Extract<UseQueryResult, { status }>` + real `createPublicClient`
 * (no `as ReturnType` / `as unknown` on helper returns).
 *
 * @module test-utils/wagmiHookTestDoubles
 */
import type { ConnectionContextType } from 'hooks/connectionProvider'
import type {
  Config,
  GetAccountReturnType,
  GetConnectorClientErrorType,
  GetConnectorClientReturnType,
  GetWalletClientErrorType,
  ReadContractErrorType,
  ReadContractsErrorType,
} from '@wagmi/core'
import type { ConnectMutate } from '@wagmi/core/query'
import type { QueryKey, QueryObserverResult, UseQueryResult } from '@tanstack/react-query'
import { buildJestWagmiConnector } from 'test-utils/jestWagmiConnectorStub'
import { createPublicClient, http, type Address, type PublicClient } from 'viem'
import { mainnet } from 'viem/chains'
import type {
  Connector,
  ResolvedRegister,
  UseConnectReturnType,
  UseDisconnectReturnType,
  UseReadContractReturnType,
  UseReadContractsReturnType,
  useConnect,
  useConnectorClient,
  usePublicClient,
  useWalletClient,
} from 'wagmi'

/** Wagmi `UseQueryReturnType<data, error>` (= TanStack result + `queryKey`). */
export type WagmiUseQueryReturnType<data, error> = UseQueryResult<data, error> & { queryKey: QueryKey }

/** Narrow success branch — avoid returning the full `UseQueryResult` union (breaks assignability). */
export type WagmiQuerySuccess<data, error> = Extract<WagmiUseQueryReturnType<data, error>, { status: 'success' }>

/** Narrow pending branch (disabled / not-yet-fetched). */
export type WagmiQueryPending<data, error> = Extract<WagmiUseQueryReturnType<data, error>, { status: 'pending' }>

/**
 * Full `status: 'success'` object matching TanStack Query + wagmi’s `UseQueryReturnType` (including `queryKey`).
 * Return type is the success discriminant only (cast-free assignability to wagmi hook returns).
 *
 * `refetch` must return `QueryObserverResult<TData, TError>` (not a bare object with inferred
 * `data: undefined`), so hooks like `useReadContracts` keep array-typed `TData` on refetch.
 */
export function createMockWagmiQuerySuccess<TData, TError = Error>(
  data: TData,
  queryKey: QueryKey = ['jest', 'wagmi', 'query'],
  refetch?: UseQueryResult<TData, TError>['refetch'],
): WagmiQuerySuccess<TData, TError> {
  const now = Date.now()
  const defaultRefetch: UseQueryResult<TData, TError>['refetch'] = async () => {
    const observerResult: QueryObserverResult<TData, TError> = {
      data,
      dataUpdatedAt: now,
      error: null,
      errorUpdatedAt: 0,
      failureCount: 0,
      failureReason: null,
      errorUpdateCount: 0,
      isError: false,
      isFetched: true,
      isFetchedAfterMount: true,
      isFetching: false,
      isLoading: false,
      isPending: false,
      isLoadingError: false,
      isInitialLoading: false,
      isPaused: false,
      isPlaceholderData: false,
      isRefetchError: false,
      isRefetching: false,
      isStale: false,
      isSuccess: true,
      status: 'success',
      fetchStatus: 'idle',
      refetch: defaultRefetch,
      promise: Promise.resolve(data),
    }
    return observerResult
  }

  return {
    data,
    dataUpdatedAt: now,
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false as const,
    isFetched: true,
    isFetchedAfterMount: true,
    isFetching: false,
    isLoading: false as const,
    isPending: false as const,
    isLoadingError: false as const,
    isInitialLoading: false as const,
    isPaused: false,
    isPlaceholderData: false as const,
    isRefetchError: false as const,
    isRefetching: false,
    isStale: false,
    isSuccess: true as const,
    status: 'success' as const,
    fetchStatus: 'idle' as const,
    promise: Promise.resolve(data),
    queryKey,
    refetch: refetch ?? defaultRefetch,
  }
}

/**
 * `status: 'pending'`, `data: undefined` — e.g. wallet client not available (disconnected / disabled query).
 * `TData` is the eventual success data type (wagmi pending still parameterizes refetch/`promise` with it).
 *
 * Pending `data: undefined` is the pending branch of `QueryObserverResult<TData, TError>`, not `TData =
 * undefined`. Annotating refetch’s return as `QueryObserverResult<TData, TError>` keeps
 * `UseReadContractsReturnType` (array `TData`) assignable.
 */
export function createMockWagmiQueryPending<TData, TError = Error>(
  queryKey: QueryKey = ['jest', 'wagmi', 'query-pending'],
  refetch?: UseQueryResult<TData, TError>['refetch'],
): WagmiQueryPending<TData, TError> {
  const defaultRefetch: UseQueryResult<TData, TError>['refetch'] = async () => {
    const observerResult: QueryObserverResult<TData, TError> = {
      data: undefined,
      dataUpdatedAt: 0,
      error: null,
      errorUpdatedAt: 0,
      failureCount: 0,
      failureReason: null,
      errorUpdateCount: 0,
      isError: false,
      isFetched: false,
      isFetchedAfterMount: false,
      isFetching: false,
      isLoading: false,
      isPending: true,
      isLoadingError: false,
      isInitialLoading: false,
      isPaused: false,
      isPlaceholderData: false,
      isRefetchError: false,
      isRefetching: false,
      isStale: false,
      isSuccess: false,
      status: 'pending',
      fetchStatus: 'idle',
      refetch: defaultRefetch,
      promise: new Promise<TData>(() => {}),
    }
    return observerResult
  }

  return {
    data: undefined,
    dataUpdatedAt: 0,
    error: null,
    errorUpdatedAt: 0,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isError: false as const,
    isFetched: false,
    isFetchedAfterMount: false,
    isFetching: false,
    isLoading: false as const,
    isPending: true as const,
    isLoadingError: false as const,
    isInitialLoading: false as const,
    isPaused: false,
    isPlaceholderData: false as const,
    isRefetchError: false as const,
    isRefetching: false,
    isStale: false,
    isSuccess: false as const,
    status: 'pending' as const,
    fetchStatus: 'idle' as const,
    promise: new Promise<TData>(() => {}),
    queryKey,
    refetch: refetch ?? defaultRefetch,
  }
}

/** Realistic `Connector` for `GetAccountReturnType` `status: 'connected'` (same builder as global Jest wagmi config). */
export function createJestConnectorForWagmiAccountMock(): Connector {
  return buildJestWagmiConnector({} as Config, {
    id: 'jest-hook-mock',
    name: 'Jest Hook Mock',
    type: 'mock',
  })
}

export function createMockWagmiAccountConnected(options: {
  address: Address
  chainId: number
  connector?: Connector
}): Extract<GetAccountReturnType, { status: 'connected' }> {
  const { address, chainId, connector = createJestConnectorForWagmiAccountMock() } = options
  return {
    address,
    addresses: [address],
    chain: undefined,
    chainId,
    connector,
    isConnected: true,
    isConnecting: false,
    isDisconnected: false,
    isReconnecting: false,
    status: 'connected',
  }
}

/** Wagmi `status: 'connecting'` account shape (matches `@wagmi/core` `GetAccountReturnType`). */
export function createMockWagmiAccountConnecting(options?: {
  address?: Address
  chainId?: number
}): Extract<GetAccountReturnType, { status: 'connecting' }> {
  const { address, chainId } = options ?? {}
  return {
    address,
    addresses: address ? [address] : undefined,
    chain: undefined,
    chainId,
    connector: undefined,
    isConnected: false,
    isReconnecting: false,
    isConnecting: true,
    isDisconnected: false,
    status: 'connecting',
  }
}

/**
 * `Connector` instance for hook tests (same builder as global Jest wagmi config).
 * Centralizes connector construction via {@link buildJestWagmiConnector} (typed `Connector`).
 */
export function createTestConnector(partial: { id: string; name: string }): Connector {
  return buildJestWagmiConnector({} as Config, {
    id: partial.id,
    name: partial.name,
    type: 'mock',
  })
}

/**
 * Idle `useDisconnect()` return shape (TanStack Query mutation `status: 'idle'` + wagmi fields).
 * Use this instead of ad-hoc `as unknown as UseDisconnectReturnType` in spec files.
 */
export function createMockUseDisconnectIdle(options: {
  connectors: readonly Connector[]
  disconnect: UseDisconnectReturnType['disconnect']
  disconnectAsync?: UseDisconnectReturnType['disconnectAsync']
}): UseDisconnectReturnType {
  const reset = jest.fn()
  const disconnectAsync =
    options.disconnectAsync ?? (jest.fn() as UseDisconnectReturnType['disconnectAsync'])
  return {
    context: undefined,
    data: undefined,
    error: null,
    failureCount: 0,
    failureReason: null,
    isPaused: false,
    submittedAt: 0,
    status: 'idle',
    variables: undefined,
    isError: false,
    isIdle: true,
    isPending: false,
    isSuccess: false,
    reset,
    connectors: options.connectors,
    disconnect: options.disconnect,
    disconnectAsync,
  }
}

type AppUseConnectReturn = UseConnectReturnType<ResolvedRegister['config']>

type AppConnectMutate = ConnectMutate<ResolvedRegister['config'], unknown>

/**
 * `ConnectMutate`-shaped stub (wagmi call signature). May return a thenable so app code
 * `await connection.connect(...)` settles like a real mutator, while still typing as `void`.
 */
export function createStubConnectMutate(
  impl: (
    variables: Parameters<AppConnectMutate>[0],
    options?: Parameters<AppConnectMutate>[1],
  ) => void | PromiseLike<NonNullable<AppUseConnectReturn['data']>>,
): AppConnectMutate {
  return (variables, options) => impl(variables, options)
}

function createStubConnectResolvedImpl(
  data: NonNullable<AppUseConnectReturn['data']>,
): AppConnectMutate {
  return (_variables, _options) => Promise.resolve(data)
}

function createStubConnectAsyncResolvedImpl(
  data: NonNullable<AppUseConnectReturn['data']>,
): AppUseConnectReturn['connectAsync'] {
  return (_variables, _options) => Promise.resolve(data)
}

/**
 * `ConnectionProvider` context value: wagmi `useConnect()` return + `__ctxId` (see `hooks/connectionProvider.tsx`).
 * Builds a valid `status: 'idle'` or `status: 'pending'` mutation shape — no spec-file casts.
 */
export function createMockConnectionContext(
  options: {
    __ctxId: string
    /** Default `idle`. Use `pending` when testing `connection?.status === 'pending'` paths. */
    mutationStatus?: 'idle' | 'pending'
    connectors?: AppUseConnectReturn['connectors']
    connect?: AppUseConnectReturn['connect']
    connectAsync?: AppUseConnectReturn['connectAsync']
    /** Required when `mutationStatus` is `pending` unless `connectors[0]` is set (used as default `variables.connector`). */
    variables?: AppUseConnectReturn['variables']
  } & Partial<Omit<AppUseConnectReturn, 'connect' | 'connectAsync' | 'connectors' | 'status'>>,
): ConnectionContextType {
  const {
    __ctxId,
    mutationStatus = 'idle',
    connectors: connectorsOpt,
    connect: connectOpt,
    connectAsync: connectAsyncOpt,
    variables: variablesOpt,
    reset: resetOpt,
    ...restPartial
  } = options

  const reset = resetOpt ?? jest.fn()
  const connectors = connectorsOpt ?? []

  const defaultConnectResolved = {
    accounts: ['0x0000000000000000000000000000000000000001'] as const,
    chainId: 1,
  } satisfies NonNullable<AppUseConnectReturn['data']>

  const connect: AppUseConnectReturn['connect'] =
    connectOpt ?? jest.fn(createStubConnectResolvedImpl(defaultConnectResolved))
  const connectAsync: AppUseConnectReturn['connectAsync'] =
    connectAsyncOpt ?? jest.fn(createStubConnectAsyncResolvedImpl(defaultConnectResolved))

  if (mutationStatus === 'pending') {
    const variablesForPending: NonNullable<AppUseConnectReturn['variables']> =
      variablesOpt ?? {
        connector: connectors[0] ?? createTestConnector({ id: 'pending-connector', name: 'Pending' }),
      }

    const pending: AppUseConnectReturn = {
      ...restPartial,
      reset,
      connectors,
      connect,
      connectAsync,
      context: undefined,
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
      isPaused: false,
      submittedAt: Date.now(),
      status: 'pending',
      variables: variablesForPending,
      isError: false,
      isIdle: false,
      isPending: true,
      isSuccess: false,
    }
    return { ...pending, __ctxId }
  }

  const idle: AppUseConnectReturn = {
    ...restPartial,
    reset,
    connectors,
    connect,
    connectAsync,
    context: undefined,
    data: undefined,
    error: null,
    failureCount: 0,
    failureReason: null,
    isPaused: false,
    submittedAt: 0,
    status: 'idle',
    variables: undefined,
    isError: false,
    isIdle: true,
    isPending: false,
    isSuccess: false,
  }
  return { ...idle, __ctxId }
}

/** `connect` mutator that rejects (thenable return so `await connection.connect(...)` catches). */
export function createMockConnectRejecting(error: Error): AppUseConnectReturn['connect'] {
  return createStubConnectMutate((_variables, _options) => Promise.reject(error))
}

/**
 * When tests only need `connectors` from `useConnect()` / ConnectionContext.
 * Prefer this Pick over fabricating a full mutation return with `as unknown`.
 */
export type MockUseConnectConnectorsOnly = Pick<ReturnType<typeof useConnect>, 'connectors'>

export function createMockUseConnectWithConnectors(
  connectors: readonly Connector[],
): MockUseConnectConnectorsOnly {
  return { connectors }
}

export function createMockWagmiAccountDisconnected(): Extract<GetAccountReturnType, { status: 'disconnected' }> {
  return {
    address: undefined,
    addresses: undefined,
    chain: undefined,
    chainId: undefined,
    connector: undefined,
    isConnected: false,
    isConnecting: false,
    isDisconnected: true,
    isReconnecting: false,
    status: 'disconnected',
  }
}

/** Production-shaped `useConnectorClient().data` (see `hooks/useEthersSigner.ts`). */
export type MockWagmiConnectorClient = GetConnectorClientReturnType<Config>

export function createMockViemWalletClientStub(client: MockWagmiConnectorClient): MockWagmiConnectorClient {
  return client
}

export function createMockUseConnectorClientSuccess(
  client: MockWagmiConnectorClient,
  queryKey: QueryKey = ['wagmi', 'connectorClient'],
): ReturnType<typeof useConnectorClient> {
  return createMockWagmiQuerySuccess<MockWagmiConnectorClient, GetConnectorClientErrorType>(client, queryKey)
}

export function createMockUseConnectorClientPending(
  queryKey: QueryKey = ['wagmi', 'connectorClient'],
): ReturnType<typeof useConnectorClient> {
  return createMockWagmiQueryPending<MockWagmiConnectorClient, GetConnectorClientErrorType>(queryKey)
}

export function createMockUseWalletClientSuccess<TData extends Record<string, unknown>>(
  walletClient: TData,
  queryKey: QueryKey = ['wagmi', 'walletClient'],
): ReturnType<typeof useWalletClient> {
  return createMockWagmiQuerySuccess<TData, GetWalletClientErrorType>(walletClient, queryKey)
}

export function createMockUseWalletClientPending(
  queryKey: QueryKey = ['wagmi', 'walletClient'],
): ReturnType<typeof useWalletClient> {
  return createMockWagmiQueryPending<Record<string, unknown>, GetWalletClientErrorType>(queryKey)
}

/**
 * viem `PublicClient` for Jest.
 *
 * When `readContract` / `multicall` overrides are passed, returns a **lightweight RPC stub**
 * (no `http()` transport) so viem does not schedule lazy imports after Jest teardown.
 * Without overrides, returns a real `createPublicClient` for integration-style tests.
 */
export function createMockViemPublicClientStub(overrides?: {
  readContract?: PublicClient['readContract']
  multicall?: PublicClient['multicall']
}): NonNullable<ReturnType<typeof usePublicClient>> {
  if (overrides?.readContract != null || overrides?.multicall != null) {
    return {
      ...(overrides.readContract != null ? { readContract: overrides.readContract } : {}),
      ...(overrides.multicall != null ? { multicall: overrides.multicall } : {}),
    } as NonNullable<ReturnType<typeof usePublicClient>>
  }
  return createPublicClient({ chain: mainnet, transport: http() })
}

export function createMockUseReadContractSuccess<TData>(
  data: TData,
  refetch?: UseQueryResult<TData, ReadContractErrorType>['refetch'],
  queryKey: QueryKey = ['wagmi', 'readContract'],
): UseReadContractReturnType {
  return createMockWagmiQuerySuccess<TData, ReadContractErrorType>(data, queryKey, refetch)
}

/** Input row for `useReadContracts` mocks — `status`/`error` optional; normalized to wagmi multicall shape. */
export type MockReadContractsResultInput = {
  result?: unknown
  error?: Error
  status?: 'success' | 'failure'
}

export type MockReadContractsResultItem =
  | { error?: undefined; result: unknown; status: 'success' }
  | { error: Error; result?: undefined; status: 'failure' }

function normalizeReadContractsResults(
  results: readonly MockReadContractsResultInput[],
): MockReadContractsResultItem[] {
  return results.map((item) => {
    if (item.status === 'failure' || item.error) {
      return {
        error: item.error ?? new Error('mock readContracts failure'),
        result: undefined,
        status: 'failure' as const,
      }
    }
    return {
      error: undefined,
      result: item.result,
      status: 'success' as const,
    }
  })
}

/**
 * `useReadContracts` success (or idle when `data` is `undefined` → pending, matching disabled queries).
 */
export function createMockWagmiReadContractsSuccess(
  data: readonly MockReadContractsResultInput[] | undefined,
  refetch?: UseQueryResult<MockReadContractsResultItem[], ReadContractsErrorType>['refetch'],
  queryKey: QueryKey = ['wagmi', 'readContracts'],
): UseReadContractsReturnType {
  if (data === undefined) {
    return createMockWagmiQueryPending<MockReadContractsResultItem[], ReadContractsErrorType>(queryKey, refetch)
  }
  return createMockWagmiQuerySuccess<MockReadContractsResultItem[], ReadContractsErrorType>(
    normalizeReadContractsResults(data),
    queryKey,
    refetch,
  )
}

export function createMockV2GetReservesReadContractsSuccess(
  results: { result?: readonly [bigint, bigint, number] }[],
  refetch?: UseQueryResult<MockReadContractsResultItem[], ReadContractsErrorType>['refetch'],
  queryKey: QueryKey = ['wagmi', 'v2GetReserves'],
): UseReadContractsReturnType {
  return createMockWagmiReadContractsSuccess(results, refetch, queryKey)
}
