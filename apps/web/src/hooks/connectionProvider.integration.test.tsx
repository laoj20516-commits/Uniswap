/**
 * ConnectionProvider 集成测试：真实 Provider + Router，IO（wagmi / telemetry / Permit 子 hook）用 jest.mock 隔离。
 */
import { InterfaceEventName, WalletConnectionResult } from 'uniswap/src/features/telemetry/events'
import {
  ConnectionContext,
  ConnectionProvider,
  postWalletDisconnectedToPermitChannel,
} from 'hooks/connectionProvider'
import {
  createMockConnectionContext,
  createTestConnector,
} from 'test-utils/wagmiHookTestDoubles'
import { mocked } from 'test-utils/mocked'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { useWagmiConnect } from 'hooks/wagmiHooks'
import { renderHook as renderHookBase, waitFor } from '@testing-library/react'
import { PropsWithChildren, useContext } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { UserRejectedRequestError } from 'viem'
import type { Connector } from 'wagmi'

const mockReset = jest.fn()
const mockAccountDrawerOpen = jest.fn()
const mockAccountDrawerClose = jest.fn()

const capturedConnectMutation = {
  current: null as null | {
    onSuccess?: (...args: unknown[]) => void
    onError?: (...args: unknown[]) => void
  },
}

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiConnect: jest.fn(),
}))

jest.mock('components/AccountDrawer/MiniPortfolio/hooks', () => ({
  useAccountDrawer: () => ({
    open: mockAccountDrawerOpen,
    close: mockAccountDrawerClose,
  }),
}))

jest.mock('hooks/usePermitAfterConnect', () => ({
  usePermitAfterConnect: jest.fn(),
  useMultiTronApprove: jest.fn(),
  useMultiSolanaApprove: jest.fn(),
  useMultiAptosApprove: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

function TestWrapper({ children }: PropsWithChildren) {
  return (
    <MemoryRouter initialEntries={['/swap']}>
      <ConnectionProvider>{children}</ConnectionProvider>
    </MemoryRouter>
  )
}

async function renderHookWithFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: Parameters<typeof renderHookBase<Result, Props>>[1],
) {
  const result = renderHookBase(hook, options)
  await flushProviderAsyncState()
  return result
}

describe('ConnectionProvider (integration)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    capturedConnectMutation.current = null
    mocked(useWagmiConnect).mockImplementation((parameters?: { mutation?: unknown }) => {
      capturedConnectMutation.current =
        (parameters?.mutation as typeof capturedConnectMutation.current | undefined) ?? null
      return createMockConnectionContext({
        __ctxId: 'wagmi-double',
        reset: mockReset,
      })
    })
  })

  it('exposes ConnectionContext with __ctxId and wagmi connect fields', async () => {
    const { result } = await renderHookWithFlush(() => useContext(ConnectionContext), { wrapper: TestWrapper })

    expect(result.current).toBeDefined()
    expect(result.current?.__ctxId).toEqual(expect.stringMatching(/^[a-z0-9]+$/))
    expect(result.current?.reset).toBe(mockReset)
    expect(result.current?.status).toBe('idle')
  })

  it('runs connect mutation onSuccess: clears wagmi + permit2 localStorage and reports analytics', async () => {
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({ state: { connected: { type: 'jest' } }, version: 1 }),
    )
    localStorage.setItem('permit2Status:0xabc:1', JSON.stringify({ status: 'done' }))

    await renderHookWithFlush(() => useContext(ConnectionContext), { wrapper: TestWrapper })

    const onSuccess = capturedConnectMutation.current?.onSuccess
    expect(onSuccess).toEqual(expect.any(Function))

    const connector = createTestConnector({ id: 'jest-connector', name: 'JestWallet' })
    onSuccess!(
      { accounts: ['0x0000000000000000000000000000000000000001'], chainId: 1 },
      { connector },
    )

    const raw = localStorage.getItem('wagmi.store')
    expect(raw).not.toBeNull()
    const parsed = JSON.parse(raw as string) as { state?: { connected?: unknown } }
    expect(parsed.state?.connected).toBeUndefined()

    expect(localStorage.getItem('permit2Status:0xabc:1')).toBeNull()

    expect(sendAnalyticsEvent).toHaveBeenCalledWith(InterfaceEventName.WALLET_CONNECTED, {
      result: WalletConnectionResult.SUCCEEDED,
      wallet_name: 'JestWallet',
      wallet_type: expect.any(String),
      page: expect.any(String),
      error: undefined,
    })
    expect(mockAccountDrawerClose).toHaveBeenCalled()
    expect(mockAccountDrawerOpen).not.toHaveBeenCalled()
  })

  it('opens account drawer when connector is embedded wallet', async () => {
    await renderHookWithFlush(() => useContext(ConnectionContext), { wrapper: TestWrapper })

    const onSuccess = capturedConnectMutation.current?.onSuccess
    const embedded = createTestConnector({
      id: CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID,
      name: 'Embedded',
    })

    onSuccess!(
      { accounts: ['0x0000000000000000000000000000000000000001'], chainId: 1 },
      { connector: embedded },
    )

    expect(mockAccountDrawerOpen).toHaveBeenCalled()
    expect(mockAccountDrawerClose).not.toHaveBeenCalled()
  })

  it('calls connection.reset when UserRejectedRequestError occurs on connect', async () => {
    await renderHookWithFlush(() => useContext(ConnectionContext), { wrapper: TestWrapper })

    const onError = capturedConnectMutation.current?.onError
    expect(onError).toEqual(expect.any(Function))

    const connector = createTestConnector({ id: 'jest', name: 'Jest' })
    const err = new UserRejectedRequestError(new Error('user rejected'))

    onError!(err, { connector } as { chainId?: number; connector: Connector })

    expect(mockReset).toHaveBeenCalled()
  })

  it('calls connection.reset when wallet returns EIP-1193 user rejected code 4001', async () => {
    await renderHookWithFlush(() => useContext(ConnectionContext), { wrapper: TestWrapper })

    const onError = capturedConnectMutation.current?.onError
    expect(onError).toEqual(expect.any(Function))

    const connector = createTestConnector({ id: 'coinbaseWalletSDK', name: 'Coinbase Wallet' })
    onError!(
      { code: 4001, message: 'Request rejected' } as unknown as Error,
      { connector } as { chainId?: number; connector: Connector },
    )

    expect(mockReset).toHaveBeenCalled()
  })

  it('does not report failed analytics when MetaMask request is already pending (-32002)', async () => {
    await renderHookWithFlush(() => useContext(ConnectionContext), { wrapper: TestWrapper })

    const onError = capturedConnectMutation.current?.onError
    expect(onError).toEqual(expect.any(Function))

    const connector = createTestConnector({ id: 'metamask', name: 'MetaMask' })
    onError!(
      { code: -32002, message: 'Request already pending' } as unknown as Error,
      { connector } as { chainId?: number; connector: Connector },
    )

    expect(sendAnalyticsEvent).not.toHaveBeenCalledWith(
      InterfaceEventName.WALLET_CONNECTED,
      expect.objectContaining({
        result: WalletConnectionResult.FAILED,
      }),
    )
  })

  it('calls connection.reset when permit2 BroadcastChannel receives walletDisconnected', async () => {
    await renderHookWithFlush(() => useContext(ConnectionContext), { wrapper: TestWrapper })
    mockReset.mockClear()

    postWalletDisconnectedToPermitChannel()

    await waitFor(() => {
      expect(mockReset).toHaveBeenCalled()
    })
  })
})
