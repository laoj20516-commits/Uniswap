/**
 * WalletConnect relay transport failures (browser WebSocket, not graphql-ws).
 * Distinct from {@link isBenignWalletConnectLifecycleMessage} pairing/TTL rejections.
 */

export function toWalletConnectRelayErrorMessage(input: unknown): string {
  if (typeof input === 'string') {
    return input
  }
  if (input instanceof Error) {
    return input.message || input.name || ''
  }
  if (input && typeof input === 'object' && 'message' in input) {
    const message = (input as { message?: unknown }).message
    return typeof message === 'string' ? message : ''
  }
  return ''
}

/** Browser / SDK relay WebSocket failures (e.g. firewall, tab socket exhaustion). */
export function isWalletConnectRelayWebSocketFailureMessage(message: string): boolean {
  const m = message.trim().toLowerCase()
  if (!m) {
    return false
  }
  const mentionsWalletConnectRelay =
    m.includes('relay.walletconnect.org') || m.includes('relay.walletconnect.com')
  if (m.includes('insufficient resources')) {
    return true
  }
  if (mentionsWalletConnectRelay && m.includes('websocket connection failed')) {
    return true
  }
  if (mentionsWalletConnectRelay && m.includes('socket stalled')) {
    return true
  }
  return false
}

export function isWalletConnectRelayWebSocketFailure(input: unknown): boolean {
  return isWalletConnectRelayWebSocketFailureMessage(toWalletConnectRelayErrorMessage(input))
}
