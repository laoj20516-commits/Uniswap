import {
  handleWalletConnectLifecycleNoise,
  prepareWalletConnectFreshSession,
  resetWalletConnectLifecycleCleanupForTests,
} from 'connection/walletConnectLifecycleCleanup'
import {
  markWalletConnectConnectEnded,
  markWalletConnectConnectStarted,
  resetWalletConnectRelayInitPolicyForTests,
} from 'connection/walletConnectRelayInitPolicy'

describe('walletConnectLifecycleCleanup', () => {
  beforeEach(() => {
    localStorage.clear()
    resetWalletConnectLifecycleCleanupForTests()
    resetWalletConnectRelayInitPolicyForTests()
  })

  it('should clear WalletConnect persistence on proposal expired', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    localStorage.setItem('keep', '1')

    expect(handleWalletConnectLifecycleNoise(new Error('Proposal expired'))).toBe(true)

    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
    expect(localStorage.getItem('keep')).toBe('1')
  })

  it('should return false for non-lifecycle errors', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    expect(handleWalletConnectLifecycleNoise(new Error('Network down'))).toBe(false)
    expect(localStorage.getItem('wc@2:client:session')).toBe('{}')
  })

  it('should not clear persistence while WalletConnect connect is in flight', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    markWalletConnectConnectStarted()
    expect(handleWalletConnectLifecycleNoise(new Error('Connection request reset'))).toBe(true)
    expect(localStorage.getItem('wc@2:client:session')).toBe('{}')
    markWalletConnectConnectEnded()
    handleWalletConnectLifecycleNoise(new Error('Connection request reset'))
    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
  })

  it('should only clear persistence once for repeated lifecycle failures', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    handleWalletConnectLifecycleNoise(new Error('Proposal expired'))
    localStorage.setItem('wc@2:client:session', '{}')
    handleWalletConnectLifecycleNoise(new Error('Proposal expired'))
    expect(localStorage.getItem('wc@2:client:session')).toBe('{}')
  })

  it('should clear wc keys via prepareWalletConnectFreshSession', async () => {
    localStorage.setItem('wc@2:client:session', '{}')
    await prepareWalletConnectFreshSession()
    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
  })

  it('should not clear AppKit @w3m cache on fresh connect when no pairing exists', async () => {
    localStorage.setItem('@w3m/recent', '[]')
    await prepareWalletConnectFreshSession()
    expect(localStorage.getItem('@w3m/recent')).toBe('[]')
  })

  it('should treat Provider not found as benign lifecycle noise', () => {
    expect(handleWalletConnectLifecycleNoise(new Error('Provider not found.'))).toBe(true)
  })
})
