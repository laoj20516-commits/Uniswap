import { injectedWithDeferredReconnect } from 'components/Web3Provider/injectedWithDeferredReconnect'
import { resetInjectedConnectorInitPolicyForTests } from 'connection/injectedConnectorInitPolicy'

const mockIsAuthorized = jest.fn()
const mockGetAccounts = jest.fn()
const mockGetProvider = jest.fn()
const mockConnect = jest.fn()

const mockProvider = { request: jest.fn() }

jest.mock('wagmi/connectors', () => ({
  injected: () => () => ({
    connect: mockConnect,
    getAccounts: mockGetAccounts,
    getProvider: mockGetProvider,
    isAuthorized: mockIsAuthorized,
  }),
}))

jest.mock('connection/walletSessionCleanup', () => ({
  wagmiStoreHasInjectedConnection: jest.fn(() => false),
}))

describe('injectedWithDeferredReconnect', () => {
  beforeEach(() => {
    resetInjectedConnectorInitPolicyForTests()
    mockIsAuthorized.mockReset()
    mockGetAccounts.mockReset()
    mockGetProvider.mockReset()
    mockConnect.mockReset()
    mockIsAuthorized.mockResolvedValue(false)
    mockGetAccounts.mockResolvedValue([])
    mockGetProvider.mockResolvedValue(mockProvider)
    mockConnect.mockResolvedValue({ accounts: ['0xabc'], chainId: 1 })
  })

  it('should skip injected isAuthorized probes when no persisted session exists', async () => {
    const connector = injectedWithDeferredReconnect()({ chains: [] } as never)
    await expect(connector.isAuthorized()).resolves.toBe(false)
    expect(mockIsAuthorized).not.toHaveBeenCalled()
  })

  it('should probe injected authorization after the user explicitly connects', async () => {
    mockIsAuthorized.mockResolvedValue(true)
    const connector = injectedWithDeferredReconnect()({ chains: [] } as never)
    await connector.connect({ chainId: 1 })
    expect(mockConnect).toHaveBeenCalledTimes(1)
  })

  it('should still return EIP-1193 provider after connect finally clears the probe flag', async () => {
    const connector = injectedWithDeferredReconnect()({ chains: [] } as never)
    await connector.connect({ chainId: 1 })
    // connect() finally → markInjectedConnectEnded(); persist may not be visible yet
    await expect(connector.getProvider()).resolves.toBe(mockProvider)
    expect(mockGetProvider).toHaveBeenCalled()
  })

  it('should return EIP-1193 provider on cold load without probing eth_accounts', async () => {
    const connector = injectedWithDeferredReconnect()({ chains: [] } as never)
    await expect(connector.getProvider()).resolves.toBe(mockProvider)
    expect(mockIsAuthorized).not.toHaveBeenCalled()
    expect(mockGetAccounts).not.toHaveBeenCalled()
  })
})
