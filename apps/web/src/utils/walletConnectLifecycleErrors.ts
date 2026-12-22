/**
 * WalletConnect / Reown SDK lifecycle rejections (pairing TTL, pending JSON-RPC TTL, relay reset).
 * These are expected when the user is slow to approve, dismisses the wallet, or a stale session expires —
 * not application bugs.
 */

export function getWalletConnectLifecycleMessage(error: unknown): string {
  if (typeof error === 'string') {
    return error
  }
  if (error instanceof Error) {
    return error.message
  }
  if (error && typeof error === 'object') {
    const o = error as { message?: unknown; shortMessage?: unknown }
    const parts = [o.message, o.shortMessage].filter((x) => typeof x === 'string') as string[]
    if (parts.length > 0) {
      return parts.join(' | ')
    }
  }
  try {
    return String(error)
  } catch {
    return ''
  }
}

export function isWalletConnectProposalExpiredMessage(message: string): boolean {
  return message.trim().toLowerCase().includes('proposal expired')
}

export function isWalletConnectRequestExpiredMessage(message: string): boolean {
  const m = message.trim().toLowerCase()
  return m.includes('request expired') || m.includes('request has expired')
}

export function isWalletConnectConnectionResetMessage(message: string): boolean {
  return message.trim().toLowerCase().includes('connection request reset')
}

/** Dev overlay filter + global unhandledrejection classification (message-only). */
export function isBenignWalletConnectLifecycleMessage(message: string): boolean {
  const m = message.trim()
  if (!m) {
    return false
  }
  if (m.includes('Force close delete origin')) {
    return true
  }
  if (isWalletConnectProposalExpiredMessage(m)) {
    return true
  }
  if (isWalletConnectRequestExpiredMessage(m)) {
    return true
  }
  if (isWalletConnectConnectionResetMessage(m)) {
    return true
  }
  if (m.toLowerCase().includes('provider not found')) {
    return true
  }
  return false
}

export function isWalletConnectLifecycleError(error: unknown): boolean {
  return isBenignWalletConnectLifecycleMessage(getWalletConnectLifecycleMessage(error))
}
