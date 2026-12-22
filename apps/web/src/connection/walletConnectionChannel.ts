let walletConnectionBC: BroadcastChannel | null = null
let walletConnectionBeforeUnloadRegistered = false

/**
 * 懒创建：避免在 Jest 执行 `setupTests.core` 的 BroadcastChannel polyfill **之前** 就执行模块顶层 `new BroadcastChannel`，
 * 导致 `permit2BC` 一直为 null 或拿到不可用的实现。
 */
export function ensureWalletConnectionBroadcastChannel(): BroadcastChannel | null {
  if (walletConnectionBC && !(walletConnectionBC as BroadcastChannel & { closed?: boolean }).closed) {
    return walletConnectionBC
  }
  walletConnectionBC = null
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
    return null
  }
  try {
    walletConnectionBC = new BroadcastChannel('wallet-connection')
  } catch {
    return null
  }
  if (!walletConnectionBeforeUnloadRegistered) {
    walletConnectionBeforeUnloadRegistered = true
    window.addEventListener('beforeunload', () => {
      try {
        if (walletConnectionBC && !(walletConnectionBC as BroadcastChannel & { closed?: boolean }).closed) {
          walletConnectionBC.close()
        }
      } catch {
        // Ignore close errors
      }
    })
  }
  return walletConnectionBC
}

export function closeWalletConnectionBroadcastChannel(): void {
  try {
    if (walletConnectionBC && !(walletConnectionBC as BroadcastChannel & { closed?: boolean }).closed) {
      walletConnectionBC.close()
    }
    walletConnectionBC = null
  } catch {
    // Ignore close errors
  }
}

export function postWalletDisconnectedToPermitChannel(): void {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
    return
  }
  // Use a short-lived poster so listeners on the long-lived `walletConnectionBC` receive the event.
  // HTML BroadcastChannel does not deliver to the same object that called `postMessage`.
  try {
    const poster = new BroadcastChannel('wallet-connection')
    poster.postMessage({ type: 'walletDisconnected' })
    poster.close()
  } catch {
    // Ignore when BroadcastChannel is unavailable (SSR / hardened WebViews).
  }
}
