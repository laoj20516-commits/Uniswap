/**
 * Injected / MetaMask SDK lifecycle rejections during `reconnectOnMount` or session restore.
 * Expected when the extension is uninstalled, disabled, or background is unavailable — not app bugs.
 */

export function getInjectedWalletLifecycleMessage(error: unknown): string {
  if (typeof error === 'string') {
    return error
  }
  if (error instanceof Error) {
    const parts = [error.message]
    if (error.cause instanceof Error) {
      parts.push(error.cause.message)
    } else if (error.cause != null) {
      parts.push(String(error.cause))
    }
    return parts.filter(Boolean).join(' | ')
  }
  if (error && typeof error === 'object') {
    const o = error as { message?: unknown; shortMessage?: unknown; cause?: unknown }
    const parts = [o.message, o.shortMessage].filter((x) => typeof x === 'string') as string[]
    if (o.cause instanceof Error) {
      parts.push(o.cause.message)
    } else if (typeof o.cause === 'string') {
      parts.push(o.cause)
    }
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

/** MetaMask inpage.js when `wagmi` reconnects but the extension background is gone. */
export function isMetaMaskExtensionUnavailableMessage(message: string): boolean {
  const m = message.trim().toLowerCase()
  if (!m) {
    return false
  }
  if (m.includes('metamask extension not found')) {
    return true
  }
  if (m.includes('failed to connect to metamask')) {
    return true
  }
  if (m.includes('restoring session') && m.includes('metamask')) {
    return true
  }
  return false
}

export function isInjectedWalletReconnectNoise(error: unknown): boolean {
  return isMetaMaskExtensionUnavailableMessage(getInjectedWalletLifecycleMessage(error))
}
