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
  if (isWalletConnectRelayOriginRejectedMessage(m)) {
    return true
  }
  return false
}

/**
 * Relay close 3000 for a page origin missing from the Reown project's Domain allowlist
 * (`WebSocket connection closed abnormally with code: 3000 (Unauthorized: origin not allowed)`).
 * Retrying cannot succeed until the origin is allowlisted at cloud.reown.com.
 */
export function isWalletConnectRelayOriginRejectedMessage(message: string): boolean {
  const m = message.trim().toLowerCase()
  return m.includes('origin not allowed') && (m.includes('code: 3000') || m.includes('unauthorized'))
}

/** Thrown from WalletConnect `connect()` when the relay rejected the page origin (close 3000). */
export class WalletConnectOriginNotAllowedError extends Error {
  readonly origin: string | undefined

  constructor(origin: string | undefined) {
    super(
      `WalletConnect relay rejected origin ${origin ?? '(unknown)'} (3000: origin not allowed). ` +
        'Add this domain to the WalletConnect project Domain allowlist at cloud.reown.com.',
    )
    this.name = 'WalletConnectOriginNotAllowedError'
    this.origin = origin
  }
}

export function isWalletConnectRelayWebSocketFailure(input: unknown): boolean {
  return isWalletConnectRelayWebSocketFailureMessage(toWalletConnectRelayErrorMessage(input))
}
