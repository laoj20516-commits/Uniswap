import {
  clearWalletConnectSessionLocally,
  hasWalletConnectPairingPersistedKeys,
  wagmiStoreHasWalletConnectConnection,
} from 'connection/walletSessionCleanup'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { ConnectionLoggerTag } from 'hooks/connectionProvider'
import { getLogger } from 'utilities/src/logger/logger'
import {
  isWalletConnectRelayOriginRejectedMessage,
  isWalletConnectRelayWebSocketFailure,
  toWalletConnectRelayErrorMessage,
} from 'utils/walletConnectRelayErrors'

let walletConnectRelayFailureGuardInstalled = false
let walletConnectRelayFailureHandled = false
const originRejectedListeners = new Set<() => void>()

/** Test-only: allow reinstalling the listener in the same jsdom realm. */
export function resetWalletConnectRelayFailureGuardForTests(): void {
  walletConnectRelayFailureGuardInstalled = false
  walletConnectRelayFailureHandled = false
  originRejectedListeners.clear()
}

/**
 * Subscribe to relay origin rejections (close 3000). Fires on every rejection, so an in-flight
 * `connect()` can abort instead of waiting on a pairing that can never complete.
 */
export function onWalletConnectRelayOriginRejected(listener: () => void): () => void {
  originRejectedListeners.add(listener)
  return () => {
    originRejectedListeners.delete(listener)
  }
}

/**
 * When relay WebSocket fails (network block, tab socket exhaustion), WalletConnect Core can retry in a
 * tight loop if a stale session remains in storage. Clear persisted session once so reconnect stops.
 */
export function handleWalletConnectRelayTransportFailure(reason: unknown): boolean {
  if (!isWalletConnectRelayWebSocketFailure(reason)) {
    return false
  }
  const isOriginRejected = isWalletConnectRelayOriginRejectedMessage(toWalletConnectRelayErrorMessage(reason))
  if (isOriginRejected) {
    originRejectedListeners.forEach((listener) => {
      listener()
    })
  }
  if (walletConnectRelayFailureHandled) {
    return true
  }
  walletConnectRelayFailureHandled = true

  if (isOriginRejected) {
    getLogger().warn(
      ConnectionLoggerTag.Connect,
      'walletConnectRelayFailureGuard',
      '[handleWalletConnectRelayTransportFailure] WalletConnect relay rejected this origin (3000); add it to the Reown project Domain allowlist',
      { origin: typeof window === 'undefined' ? undefined : window.location.origin },
    )
  }

  if (hasWalletConnectPairingPersistedKeys() || wagmiStoreHasWalletConnectConnection()) {
    clearWalletConnectSessionLocally()
    getLogger().warn(
      ConnectionLoggerTag.Connect,
      'walletConnectRelayFailureGuard',
      '[handleWalletConnectRelayTransportFailure] cleared WalletConnect persistence after relay WebSocket failure',
      { message: toWalletConnectRelayErrorMessage(reason).slice(0, 256) },
    )
    void import('wagmi/actions')
      .then(({ disconnect }) =>
        import('components/Web3Provider/wagmiConfig').then(({ wagmiConfig }) => {
          const wcConnector = wagmiConfig.connectors.find(
            (c) => c.id === CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID,
          )
          if (!wcConnector) {
            return undefined
          }
          return disconnect(wagmiConfig, { connector: wcConnector }).catch(() => undefined)
        }),
      )
      .catch(() => undefined)
  }

  return true
}

export function installWalletConnectRelayFailureGuard(): void {
  if (typeof window === 'undefined' || walletConnectRelayFailureGuardInstalled) {
    return
  }
  walletConnectRelayFailureGuardInstalled = true

  window.addEventListener('error', (event) => {
    if (!handleWalletConnectRelayTransportFailure(event.error ?? event.message)) {
      return
    }
    event.preventDefault()
  })

  window.addEventListener('unhandledrejection', (event) => {
    if (!handleWalletConnectRelayTransportFailure(event.reason)) {
      return
    }
    event.preventDefault()
  })
}
