import {
  clearWagmiConnectedSnapshotOnConnectSuccess,
  clearWagmiPersistedConnection,
  clearWalletConnectPersistedStorage,
  finalizeWalletSessionLocally,
  runWalletSessionDisconnect,
  sanitizeInjectedWalletPersistenceBeforeHydrate,
  sanitizeWalletConnectPersistenceBeforeHydrate,
  sanitizeWalletPersistenceBeforeHydrate,
  wagmiStoreHasInjectedConnection,
  wagmiStoreHasWalletConnectConnection,
} from 'connection/walletSessionCleanup'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { postWalletDisconnectedToPermitChannel } from 'connection/walletConnectionChannel'

jest.mock('connection/walletConnectionChannel', () => {
  const actual = jest.requireActual('connection/walletConnectionChannel')
  return {
    ...actual,
    postWalletDisconnectedToPermitChannel: jest.fn(),
  }
})

describe('walletSessionCleanup', () => {
  beforeEach(() => {
    localStorage.clear()
    jest.clearAllMocks()
  })

  it('should clear only wagmi connected snapshot on connect success', () => {
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({
        state: {
          connected: { id: 'wc' },
          connections: { wc: { accounts: ['0x1'] } },
          current: 'wc',
        },
        version: 2,
      }),
    )

    clearWagmiConnectedSnapshotOnConnectSuccess()

    const parsed = JSON.parse(localStorage.getItem('wagmi.store') as string) as {
      state?: Record<string, unknown>
    }
    expect(parsed.state?.connected).toBeUndefined()
    expect(parsed.state?.connections).toBeDefined()
    expect(parsed.state?.current).toBe('wc')
  })

  it('should clear wagmi connections and connected state on disconnect', () => {
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({
        state: {
          connected: { id: 'wc' },
          connections: { wc: { accounts: ['0x1'] } },
          current: 'wc',
        },
        version: 2,
      }),
    )

    clearWagmiPersistedConnection()

    const parsed = JSON.parse(localStorage.getItem('wagmi.store') as string) as {
      state?: Record<string, unknown>
    }
    expect(parsed.state?.connected).toBeUndefined()
    expect(parsed.state?.connections).toBeUndefined()
    expect(parsed.state?.current).toBeUndefined()
  })

  it('should remove WalletConnect persisted keys', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    localStorage.setItem('@w3m/recent', '[]')
    localStorage.setItem('unrelated', 'keep')

    clearWalletConnectPersistedStorage()

    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
    expect(localStorage.getItem('@w3m/recent')).toBeNull()
    expect(localStorage.getItem('unrelated')).toBe('keep')
  })

  it('should always finalize locally when disconnect throws', async () => {
    localStorage.setItem('recentConnectorId', 'walletConnect')
    localStorage.setItem('wc@2:core:pairing', '{}')

    await runWalletSessionDisconnect(() => {
      throw new Error('relay down')
    })

    expect(localStorage.getItem('recentConnectorId')).toBeNull()
    expect(localStorage.getItem('wc@2:core:pairing')).toBeNull()
    expect(postWalletDisconnectedToPermitChannel).toHaveBeenCalled()
  })

  it('should finalize locally when disconnect times out', async () => {
    jest.useFakeTimers()
    localStorage.setItem('recentConnectorId', 'walletConnect')

    const pending = runWalletSessionDisconnect(
      () =>
        new Promise<void>(() => {
          /* never resolves */
        }),
    )
    jest.advanceTimersByTime(5_001)
    await pending

    expect(localStorage.getItem('recentConnectorId')).toBeNull()
    jest.useRealTimers()
  })

  it('should post walletDisconnected on finalizeWalletSessionLocally', () => {
    finalizeWalletSessionLocally()
    expect(postWalletDisconnectedToPermitChannel).toHaveBeenCalled()
  })

  it('should clear orphan wc@2 storage when wagmi has no WalletConnect connection', () => {
    localStorage.setItem('wc@2:client:session', '{}')

    sanitizeWalletConnectPersistenceBeforeHydrate()

    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
  })

  it('should clear orphan wagmi WalletConnect session when wc@2 storage is missing', () => {
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({
        state: {
          connections: {
            abc: {
              connector: { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
            },
          },
        },
        version: 2,
      }),
    )

    sanitizeWalletConnectPersistenceBeforeHydrate()

    expect(wagmiStoreHasWalletConnectConnection()).toBe(false)
  })

  it('should clear orphan wagmi injected session when window.ethereum is absent', () => {
    const saved = window.ethereum
    Reflect.deleteProperty(window, 'ethereum')
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({
        state: {
          connections: {
            inj: {
              connector: { id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID },
            },
          },
        },
        version: 2,
      }),
    )
    localStorage.setItem('recentConnectorId', CONNECTION_PROVIDER_IDS.METAMASK_RDNS)

    try {
      sanitizeInjectedWalletPersistenceBeforeHydrate()
      expect(wagmiStoreHasInjectedConnection()).toBe(false)
      expect(localStorage.getItem('recentConnectorId')).toBeNull()
    } finally {
      if (saved === undefined) {
        Reflect.deleteProperty(window, 'ethereum')
      } else {
        window.ethereum = saved
      }
    }
  })

  it('should not clear injected session when window.ethereum is present', () => {
    window.ethereum = { isMetaMask: true } as unknown as NonNullable<typeof window.ethereum>
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({
        state: {
          connections: {
            inj: {
              connector: { id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID },
            },
          },
        },
        version: 2,
      }),
    )

    sanitizeInjectedWalletPersistenceBeforeHydrate()

    expect(wagmiStoreHasInjectedConnection()).toBe(true)
  })

  it('sanitizeWalletPersistenceBeforeHydrate should run injected and WalletConnect sanitizers', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    sanitizeWalletPersistenceBeforeHydrate()
    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
  })
})
