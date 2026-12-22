import {
  isWalletConnectRelayWebSocketFailure,
  isWalletConnectRelayWebSocketFailureMessage,
} from 'utils/walletConnectRelayErrors'

describe('walletConnectRelayErrors', () => {
  it('should detect Insufficient resources', () => {
    expect(isWalletConnectRelayWebSocketFailureMessage('Insufficient resources')).toBe(true)
  })

  it('should detect relay host WebSocket connection failed messages', () => {
    expect(
      isWalletConnectRelayWebSocketFailureMessage(
        'WebSocket connection failed for host: wss://relay.walletconnect.org',
      ),
    ).toBe(true)
  })

  it('should detect socket stalled to WalletConnect relay', () => {
    expect(
      isWalletConnectRelayWebSocketFailureMessage(
        'Socket stalled when trying to connect to wss://relay.walletconnect.com',
      ),
    ).toBe(true)
  })

  it('should not classify graphql-ws interruption as WalletConnect relay failure', () => {
    expect(isWalletConnectRelayWebSocketFailureMessage('Connection interrupted while trying to subscribe')).toBe(
      false,
    )
  })

  it('should detect relay close 3000 when the page origin is not allowlisted', () => {
    expect(
      isWalletConnectRelayWebSocketFailure(
        new Error('WebSocket connection closed abnormally with code: 3000 (Unauthorized: origin not allowed)'),
      ),
    ).toBe(true)
  })

  it('should not classify unrelated close codes or messages as origin rejection', () => {
    expect(isWalletConnectRelayWebSocketFailureMessage('WebSocket connection closed abnormally with code: 1006')).toBe(
      false,
    )
    expect(isWalletConnectRelayWebSocketFailureMessage('')).toBe(false)
  })

  it('should classify Error instances', () => {
    expect(
      isWalletConnectRelayWebSocketFailure(
        new Error('WebSocket connection failed for host: wss://relay.walletconnect.org'),
      ),
    ).toBe(true)
  })
})
