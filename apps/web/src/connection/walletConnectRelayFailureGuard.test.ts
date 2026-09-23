import {
  handleWalletConnectRelayTransportFailure,
  resetWalletConnectRelayFailureGuardForTests,
} from 'connection/walletConnectRelayFailureGuard'

describe('walletConnectRelayFailureGuard', () => {
  beforeEach(() => {
    localStorage.clear()
    resetWalletConnectRelayFailureGuardForTests()
  })

  it('should clear WalletConnect persistence on first relay WebSocket failure when wc@2 keys exist', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    localStorage.setItem('unrelated', 'keep')

    expect(handleWalletConnectRelayTransportFailure('Insufficient resources')).toBe(true)

    expect(localStorage.getItem('wc@2:client:session')).toBeNull()
    expect(localStorage.getItem('unrelated')).toBe('keep')
  })

  it('should return false when failure is not relay-related', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    expect(handleWalletConnectRelayTransportFailure('Unexpected server response: 401')).toBe(false)
    expect(localStorage.getItem('wc@2:client:session')).toBe('{}')
  })

  it('should only clear persistence once for repeated relay failures', () => {
    localStorage.setItem('wc@2:client:session', '{}')
    handleWalletConnectRelayTransportFailure('Insufficient resources')
    localStorage.setItem('wc@2:client:session', '{}')
    handleWalletConnectRelayTransportFailure('Insufficient resources')
    expect(localStorage.getItem('wc@2:client:session')).toBe('{}')
  })
})
