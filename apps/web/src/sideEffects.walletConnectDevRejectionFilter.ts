/**
 * WalletConnect / Sign Client often rejects with relay lifecycle messages that are expected in dev
 * (clear site data, HMR, duplicate tabs, expired pairing / pending request TTL). Those still surface
 * as `unhandledrejection` and spam CRA’s runtime error overlay — they are not actionable app bugs.
 */

import { isNodeDevelopmentEnv } from 'utilities/src/environment/nodeProcessEnv'
import {
  getWalletConnectLifecycleMessage,
  isBenignWalletConnectLifecycleMessage,
} from 'utils/walletConnectLifecycleErrors'

let walletConnectDevRejectionFilterInstalled = false

/** Exported for unit tests; keep in sync with `installWalletConnectDevUnhandledRejectionFilter`. */
// eslint-disable-next-line import/no-unused-modules -- used in sideEffects.walletConnectDevRejectionFilter.test.ts
export function isBenignWalletConnectDevRejection(message: string): boolean {
  return isBenignWalletConnectLifecycleMessage(message)
}

/** Test-only: allow installing the listener more than once in the same jsdom realm. */
// eslint-disable-next-line import/no-unused-modules -- used in sideEffects.walletConnectDevRejectionFilter.test.ts
export function resetWalletConnectDevRejectionFilterForTests(): void {
  walletConnectDevRejectionFilterInstalled = false
}

/**
 * Dev-only: swallow known WalletConnect relay rejections so they do not hit the global error overlay.
 * Production keeps default behavior (real failures still surface).
 */
export function installWalletConnectDevUnhandledRejectionFilter(): void {
  if (typeof window === 'undefined' || !isNodeDevelopmentEnv()) {
    return
  }
  if (walletConnectDevRejectionFilterInstalled) {
    return
  }
  walletConnectDevRejectionFilterInstalled = true

  window.addEventListener('unhandledrejection', (event) => {
    const msg = getWalletConnectLifecycleMessage(event.reason)
    if (isBenignWalletConnectDevRejection(msg)) {
      event.preventDefault()
    }
  })
}
