import {
  hasWalletConnectPairingPersistedKeys,
  wagmiStoreHasWalletConnectConnection,
} from 'connection/walletSessionCleanup'

/** True while `walletConnectWithDeferredRelay.connect()` is in flight (relay handshake / QR modal). */
let walletConnectConnectInFlight = false

/** Test-only: reset in-flight connect flag between cases. */
export function resetWalletConnectRelayInitPolicyForTests(): void {
  walletConnectConnectInFlight = false
}

export function markWalletConnectConnectStarted(): void {
  walletConnectConnectInFlight = true
}

export function markWalletConnectConnectEnded(): void {
  walletConnectConnectInFlight = false
}

/** True while `walletConnectWithDeferredRelay.connect()` has not finished (success or throw). */
export function isWalletConnectConnectInFlight(): boolean {
  return walletConnectConnectInFlight
}

/** Whether WalletConnect Core / relay may initialize (persisted session or explicit user connect). */
export function shouldInitializeWalletConnectRelay(userInitiatedConnect: boolean): boolean {
  return (
    userInitiatedConnect ||
    walletConnectConnectInFlight ||
    hasWalletConnectPairingPersistedKeys() ||
    wagmiStoreHasWalletConnectConnection()
  )
}
