import {
  isWalletConnectConnectInFlight,
  markWalletConnectConnectEnded,
  markWalletConnectConnectStarted,
  resetWalletConnectRelayInitPolicyForTests,
  shouldInitializeWalletConnectRelay,
} from 'connection/walletConnectRelayInitPolicy'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'

describe('shouldInitializeWalletConnectRelay', () => {
  beforeEach(() => {
    localStorage.clear()
    resetWalletConnectRelayInitPolicyForTests()
  })

  it('should return false when no user connect flag and no persisted WalletConnect state', () => {
    expect(shouldInitializeWalletConnectRelay(false)).toBe(false)
  })

  it('should return true when user explicitly chose WalletConnect', () => {
    expect(shouldInitializeWalletConnectRelay(true)).toBe(true)
  })

  it('should return true while connect is in flight even when userInitiated flag is false', () => {
    markWalletConnectConnectStarted()
    expect(isWalletConnectConnectInFlight()).toBe(true)
    expect(shouldInitializeWalletConnectRelay(false)).toBe(true)
    markWalletConnectConnectEnded()
    expect(isWalletConnectConnectInFlight()).toBe(false)
    expect(shouldInitializeWalletConnectRelay(false)).toBe(false)
  })

  it('should return true when wc@2 storage exists', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    expect(shouldInitializeWalletConnectRelay(false)).toBe(true)
  })

  it('should return false when only AppKit @w3m cache exists (theme bootstrap)', () => {
    localStorage.setItem('@w3m/recent', '[]')
    expect(shouldInitializeWalletConnectRelay(false)).toBe(false)
  })

  it('should return true when wagmi.store references WalletConnect', () => {
    localStorage.setItem(
      'wagmi.store',
      JSON.stringify({
        state: {
          connections: {
            wc: {
              connector: { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
            },
          },
        },
      }),
    )
    expect(shouldInitializeWalletConnectRelay(false)).toBe(true)
  })
})
