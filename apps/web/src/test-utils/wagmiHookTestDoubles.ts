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
 * @module test-utils/wagmiHookTestDoubles
 */
import type { ConnectionContextType } from 'hooks/connectionProvider'
import type { Config, GetAccountReturnType, GetWalletClientErrorType } from '@wagmi/core'
import type { ConnectMutate } from '@wagmi/core/query'
import type { QueryKey, UseQueryResult } from '@tanstack/react-query'
import type { Address } from 'viem'
import type {
  Connector,
  ResolvedRegister,
  UseConnectReturnType,
  UseDisconnectReturnType,
  UseReadContractReturnType,
  useConnect,
  usePublicClient,
  useWalletClient,
} from 'wagmi'
import { buildJestWagmiConnector } from 'test-utils/jestWagmiConnectorStub'

/**
 * Full `status: 'success'` object matching TanStack Query + wagmi’s `UseQueryReturnType` (including `queryKey`).
 */
export function createMockWagmiQuerySuccess<TData, TError = Error>(
  data: TData,
  queryKey: QueryKey = ['jest', 'wagmi', 'query'],
  refetch?: jest.Mock,
): UseQueryResult<TData, TError> & { queryKey: QueryKey } {
  const now = Date.now()
  const refetchFn = (refetch ?? jest.fn()) as UseQueryResult<TData, TError>['refetch']
  const resolved = Promise.resolve(data)

  return {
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
    refetch: refetchFn,
    promise: resolved,
    status: 'success',
    fetchStatus: 'idle',
    queryKey,
  }
}

/**
 * `status: 'pending'`, `data: undefined` — e.g. wallet client not available (disconnected / disabled query).
 */
export function createMockWagmiQueryPending<TData = never, TError = Error>(
  queryKey: QueryKey = ['jest', 'wagmi', 'query-pending'],
): UseQueryResult<TData | undefined, TError> & { queryKey: QueryKey } {
  const pendingPromise = new Promise<TData | undefined>(() => {})

  return {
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
    refetch: jest.fn() as UseQueryResult<TData | undefined, TError>['refetch'],
    promise: pendingPromise,
    status: 'pending',
    fetchStatus: 'idle',
    queryKey,
  }
}

/** Realistic `Connector` for `GetAccountReturnType` `status: 'connected'` (same builder as global Jest wagmi config). */
export function createJestConnectorForWagmiAccountMock(): Connector {
  return buildJestWagmiConnector({} as Config, {
    id: 'jest-hook-mock',
    name: 'Jest Hook Mock',
    type: 'mock',
  }) as unknown as Connector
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
 * Centralizes the wagmi `Connector` cast that `buildJestWagmiConnector` requires.
 */
export function createTestConnector(partial: { id: string; name: string }): Connector {
  return buildJestWagmiConnector({} as Config, {
    id: partial.id,
    name: partial.name,
    type: 'mock',
  }) as unknown as Connector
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
 * When tests only need `connectors` from `useConnect()`; cast matches app return shape.
 * Full mutation fields are omitted — same pattern as `createMockViemPublicClientStub`.
 */
export function createMockUseConnectWithConnectors(connectors: readonly Connector[]): ReturnType<typeof useConnect> {
  return { connectors } as unknown as ReturnType<typeof useConnect>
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

export function createMockUseWalletClientSuccess(
  /** Partial viem client is fine; cast matches app `useWalletClient()` return shape. */
  walletClient: Record<string, unknown>,
  queryKey: QueryKey = ['wagmi', 'walletClient'],
): ReturnType<typeof useWalletClient> {
  return createMockWagmiQuerySuccess(walletClient, queryKey) as unknown as ReturnType<typeof useWalletClient>
}

export function createMockUseWalletClientPending(
  queryKey: QueryKey = ['wagmi', 'walletClient'],
): ReturnType<typeof useWalletClient> {
  return createMockWagmiQueryPending<Record<string, unknown>, GetWalletClientErrorType>(
    queryKey,
  ) as unknown as ReturnType<typeof useWalletClient>
}

/** Only the methods your test touches need to exist; cast matches app `usePublicClient()` return shape. */
export function createMockViemPublicClientStub(impl: Record<string, unknown>): ReturnType<typeof usePublicClient> {
  return impl as unknown as ReturnType<typeof usePublicClient>
}

export function createMockUseReadContractSuccess<TData>(
  data: TData,
  refetch?: jest.Mock,
  queryKey: QueryKey = ['wagmi', 'readContract'],
): UseReadContractReturnType {
  return createMockWagmiQuerySuccess(data, queryKey, refetch) as unknown as UseReadContractReturnType
}
