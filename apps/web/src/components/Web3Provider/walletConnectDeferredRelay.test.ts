import {
  resetWalletConnectDeferredRelayStateForTests,
  walletConnectWithDeferredRelay,
} from 'components/Web3Provider/walletConnectDeferredRelay'
import { WC_PARAMS } from 'components/Web3Provider/walletConnect'
import { resetWalletConnectLifecycleCleanupForTests } from 'connection/walletConnectLifecycleCleanup'
import {
  handleWalletConnectRelayTransportFailure,
  resetWalletConnectRelayFailureGuardForTests,
} from 'connection/walletConnectRelayFailureGuard'
import { resetWalletConnectRelayInitPolicyForTests } from 'connection/walletConnectRelayInitPolicy'
import { WalletConnectOriginNotAllowedError } from 'utils/walletConnectRelayErrors'

const mockConnect = jest.fn()
const mockGetProvider = jest.fn()
const mockRunWalletConnectUserConnect = jest.fn()

jest.mock('wagmi/connectors', () => ({
  walletConnect: () => () => ({
    connect: mockConnect,
    getProvider: mockGetProvider,
    isAuthorized: jest.fn(),
    disconnect: jest.fn(),
  }),
}))

jest.mock('connection/walletConnectConnectorInvocation', () => ({
  invokeWalletConnectConnectorMethod: (fn: () => Promise<unknown>) => fn(),
  runWalletConnectUserConnect: (fn: () => Promise<unknown>, options?: { shouldRetry?: () => boolean }) =>
    mockRunWalletConnectUserConnect(fn, options),
}))

const ORIGIN_REJECTED = new Error(
  'WebSocket connection closed abnormally with code: 3000 (Unauthorized: origin not allowed)',
)

function createConnector() {
  return walletConnectWithDeferredRelay(WC_PARAMS)({
    chains: [],
  } as never)
}

describe('walletConnectWithDeferredRelay', () => {
  beforeEach(() => {
    resetWalletConnectDeferredRelayStateForTests()
    resetWalletConnectRelayInitPolicyForTests()
    resetWalletConnectLifecycleCleanupForTests()
    resetWalletConnectRelayFailureGuardForTests()
    mockConnect.mockReset()
    mockGetProvider.mockReset()
    mockRunWalletConnectUserConnect.mockReset()
    mockRunWalletConnectUserConnect.mockImplementation((fn: () => Promise<unknown>) => fn())
  })

  it('should coalesce overlapping connect calls into one SDK connect', async () => {
    let resolveConnect!: (value: { accounts: string[] }) => void
    mockConnect.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConnect = resolve
        }),
    )

    const connector = createConnector()

    const first = connector.connect({ chainId: 1 })
    const second = connector.connect({ chainId: 1 })

    expect(mockConnect).toHaveBeenCalledTimes(1)

    resolveConnect({ accounts: ['0xabc'] })
    await expect(Promise.all([first, second])).resolves.toEqual([
      { accounts: ['0xabc'] },
      { accounts: ['0xabc'] },
    ])
  })

  it('should reject connect and close the QR modal when the relay rejects the origin', async () => {
    // Arrange: the SDK pairing never settles, as observed when the relay returns close code 3000.
    mockConnect.mockImplementation(() => new Promise(() => undefined))
    const closeModal = jest.fn()
    mockGetProvider.mockResolvedValue({ modal: { close: closeModal } })
    const connector = createConnector()

    // Act
    const pending = connector.connect({ chainId: 1 })
    handleWalletConnectRelayTransportFailure(ORIGIN_REJECTED)

    // Assert
    await expect(pending).rejects.toBeInstanceOf(WalletConnectOriginNotAllowedError)
    await Promise.resolve()
    expect(closeModal).toHaveBeenCalledTimes(1)
  })

  it('should disable the silent reset retry after an origin rejection', async () => {
    mockConnect.mockImplementation(() => new Promise(() => undefined))
    mockGetProvider.mockResolvedValue({})
    const connector = createConnector()

    const pending = connector.connect({ chainId: 1 })
    const shouldRetry: () => boolean = mockRunWalletConnectUserConnect.mock.calls[0][1].shouldRetry
    expect(shouldRetry()).toBe(true)

    handleWalletConnectRelayTransportFailure(ORIGIN_REJECTED)

    await expect(pending).rejects.toBeInstanceOf(WalletConnectOriginNotAllowedError)
    expect(shouldRetry()).toBe(false)
  })

  it('should allow a fresh connect after an origin rejection settles', async () => {
    mockConnect.mockImplementationOnce(() => new Promise(() => undefined))
    mockGetProvider.mockResolvedValue({})
    const connector = createConnector()

    const first = connector.connect({ chainId: 1 })
    handleWalletConnectRelayTransportFailure(ORIGIN_REJECTED)
    await expect(first).rejects.toBeInstanceOf(WalletConnectOriginNotAllowedError)

    mockConnect.mockResolvedValueOnce({ accounts: ['0xabc'], chainId: 1 })
    await expect(connector.connect({ chainId: 1 })).resolves.toEqual({ accounts: ['0xabc'], chainId: 1 })
    expect(mockConnect).toHaveBeenCalledTimes(2)
  })

  it('should ignore non-origin relay failures during connect', async () => {
    let resolveConnect!: (value: { accounts: string[]; chainId: number }) => void
    mockConnect.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConnect = resolve
        }),
    )
    const connector = createConnector()

    const pending = connector.connect({ chainId: 1 })
    handleWalletConnectRelayTransportFailure(new Error('WebSocket connection closed abnormally with code: 1006'))
    resolveConnect({ accounts: ['0xabc'], chainId: 1 })

    await expect(pending).resolves.toEqual({ accounts: ['0xabc'], chainId: 1 })
  })
})
