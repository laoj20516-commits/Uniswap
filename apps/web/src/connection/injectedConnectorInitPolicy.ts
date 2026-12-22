import { wagmiStoreHasInjectedConnection } from 'connection/walletSessionCleanup'

/** True while the user explicitly chose injected / MetaMask in the connect flow. */
let injectedUserInitiatedConnect = false

/** Test-only: reset module flag between cases. */
// eslint-disable-next-line import/no-unused-modules -- used in injectedConnectorInitPolicy.test.ts (CRA ESLint does not count test imports)
export function resetInjectedConnectorInitPolicyForTests(): void {
  injectedUserInitiatedConnect = false
}

export function markInjectedConnectStarted(): void {
  injectedUserInitiatedConnect = true
}

export function markInjectedConnectEnded(): void {
  injectedUserInitiatedConnect = false
}

/** Whether wagmi may call injected `isAuthorized` / account probes (persisted session or explicit connect). */
export function shouldProbeInjectedConnectorOnMount(): boolean {
  return injectedUserInitiatedConnect || wagmiStoreHasInjectedConnection()
}
