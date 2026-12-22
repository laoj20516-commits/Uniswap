import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { ConnectionLoggerTag } from 'hooks/connectionProvider'
import { getLogger } from 'utilities/src/logger/logger'
import {
  getWalletConnectLifecycleMessage,
  isBenignWalletConnectLifecycleMessage,
} from 'utils/walletConnectLifecycleErrors'
import { isWalletConnectConnectInFlight } from 'connection/walletConnectRelayInitPolicy'
import {
  clearWalletConnectSessionLocally,
  hasWalletConnectPairingPersistedKeys,
  wagmiStoreHasWalletConnectConnection,
} from 'connection/walletSessionCleanup'

let walletConnectLifecycleCleanupHandled = false
let walletConnectLifecycleGuardInstalled = false

/** Test-only: reset module state between cases. */
export function resetWalletConnectLifecycleCleanupForTests(): void {
  walletConnectLifecycleCleanupHandled = false
  walletConnectLifecycleGuardInstalled = false
}

export function isWalletConnectConnectorId(connectorId: string | undefined): boolean {
  return (
    connectorId === CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID ||
    connectorId === CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID
  )
}

/**
 * Drop stale `wc@2:` / wagmi WalletConnect rows so the next connect starts a fresh pairing (avoids
 * `Proposal expired` / `Connection request reset` loops from `reconnectOnMount` or abandoned QR flows).
 */
export function handleWalletConnectLifecycleNoise(reason: unknown): boolean {
  const message = getWalletConnectLifecycleMessage(reason)
  if (!isBenignWalletConnectLifecycleMessage(message)) {
    return false
  }
  // Do not tear down storage while connect() is active — global guards and SDK rejections can fire
  // mid-pairing; clearing here causes `Connection request reset` and forces a visible retry.
  if (isWalletConnectConnectInFlight()) {
    getLogger().debug(
      ConnectionLoggerTag.Connect,
      'walletConnectLifecycleCleanup',
      '[handleWalletConnectLifecycleNoise] skipped persistence clear (connect in flight)',
      { message: message.slice(0, 256) },
    )
    return true
  }
  if (walletConnectLifecycleCleanupHandled) {
    return true
  }
  walletConnectLifecycleCleanupHandled = true
  clearWalletConnectSessionLocally()
  getLogger().debug(
    ConnectionLoggerTag.Connect,
    'walletConnectLifecycleCleanup',
    '[handleWalletConnectLifecycleNoise] cleared WalletConnect persistence after lifecycle rejection',
    { message: message.slice(0, 256) },
  )
  return true
}

/** Reset cleanup debounce when the user explicitly starts a new WalletConnect session. */
function resetWalletConnectLifecycleCleanupDebounce(): void {
  walletConnectLifecycleCleanupHandled = false
}

/**
 * Before a user-initiated WalletConnect connect: clear stale relay/pairing + wagmi WC rows so Core does
 * not resume an expired proposal. Do not call wagmi `disconnect()` here — the deferred WalletConnect
 * connector throws ProviderNotFoundError synchronously when relay was never initialized.
 */
export async function prepareWalletConnectFreshSession(): Promise<void> {
  resetWalletConnectLifecycleCleanupDebounce()
  // AppKit writes `@w3m/*` at theme bootstrap; clearing it right before connect races Core init
  // (`Connection request reset` on first click, second click succeeds). Only tear down real pairings.
  if (hasWalletConnectPairingPersistedKeys() || wagmiStoreHasWalletConnectConnection()) {
    clearWalletConnectSessionLocally()
  }
}

export function installWalletConnectLifecycleGuard(): void {
  if (typeof window === 'undefined' || walletConnectLifecycleGuardInstalled) {
    return
  }
  walletConnectLifecycleGuardInstalled = true

  const suppressLifecycleEvent = (event: Event & { error?: unknown; reason?: unknown; message?: unknown }) => {
    const payload = 'reason' in event ? event.reason : (event.error ?? event.message)
    if (!handleWalletConnectLifecycleNoise(payload)) {
      return
    }
    event.preventDefault()
  }

  window.addEventListener('error', suppressLifecycleEvent, true)
  window.addEventListener('unhandledrejection', suppressLifecycleEvent, true)
}
