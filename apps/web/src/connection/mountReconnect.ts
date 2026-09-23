import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import type { Connector } from 'wagmi'

/**
 * Which EVM connectors the app should reconnect on mount. Empty means reconnect nothing.
 * Gated on the app-owned recentConnectorId record (cleared by "clear site data"), plus a
 * Safe carve-out: Safe iframe sessions only ever connect via reconnect and never write a
 * recentConnectorId, so we reconnect the Safe connector whenever running framed.
 *
 * Aligns with Uniswap interface `apps/web/src/connection/mountReconnect.ts` (INFRA-2902):
 * blanket `reconnectOnMount` probes every connector (including Coinbase Smart Wallet /
 * WalletConnect) and can open popups / reset pairings without a user gesture.
 */
export function getConnectorsToReconnect(params: {
  recentConnectorId?: string
  isIframe: boolean
  connectors: readonly Connector[]
}): Connector[] {
  const { recentConnectorId, isIframe, connectors } = params
  const result: Connector[] = []

  if (recentConnectorId) {
    const recent = connectors.find((connector) => connector.id === recentConnectorId)
    if (recent) {
      result.push(recent)
    }
  }

  if (isIframe) {
    const safe = connectors.find((connector) => connector.id === CONNECTION_PROVIDER_IDS.SAFE_CONNECTOR_ID)
    if (safe && !result.includes(safe)) {
      result.push(safe)
    }
  }

  return result
}

// Flips true once the mount reconnect attempt has run, so the accounts store can report the
// pending reconnect synchronously on the first render (before the effect fires) and then stop.
let settled = false
const listeners = new Set<() => void>()

export function getMountReconnectSettled(): boolean {
  return settled
}

export function subscribeMountReconnectSettled(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Test-only: reset module latch between Jest cases. */
export function resetMountReconnectSettledForTests(): void {
  settled = false
  listeners.clear()
}

export function settleMountReconnect(): void {
  if (settled) {
    return
  }
  settled = true
  listeners.forEach((listener) => listener())
}
