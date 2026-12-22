import {
  clearWalletConnectSessionLocally,
  hasWalletConnectPairingPersistedKeys,
  wagmiStoreHasWalletConnectConnection,
} from 'connection/walletSessionCleanup'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { ConnectionLoggerTag } from 'hooks/connectionProvider'
import { getLogger } from 'utilities/src/logger/logger'
import {
  isWalletConnectRelayWebSocketFailure,
  toWalletConnectRelayErrorMessage,
} from 'utils/walletConnectRelayErrors'

let walletConnectRelayFailureGuardInstalled = false
let walletConnectRelayFailureHandled = false

/** Test-only: allow reinstalling the listener in the same jsdom realm. */
export function resetWalletConnectRelayFailureGuardForTests(): void {
  walletConnectRelayFailureGuardInstalled = false
  walletConnectRelayFailureHandled = false
}

/**
 * When relay WebSocket fails (network block, tab socket exhaustion), WalletConnect Core can retry in a
 * tight loop if a stale session remains in storage. Clear persisted session once so reconnect stops.
 */
export function handleWalletConnectRelayTransportFailure(reason: unknown): boolean {
  if (!isWalletConnectRelayWebSocketFailure(reason)) {
    return false
  }
  if (walletConnectRelayFailureHandled) {
    return true
  }
  walletConnectRelayFailureHandled = true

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
