import {
  markInjectedConnectEnded,
  markInjectedConnectStarted,
  shouldProbeInjectedConnectorOnMount,
} from 'connection/injectedConnectorInitPolicy'
import { createConnector } from 'wagmi'
import { injected, type InjectedParameters } from 'wagmi/connectors'

/**
 * wagmi `reconnectOnMount` calls `isAuthorized()` on every connector. The stock injected connector
 * probes `eth_accounts` via `window.ethereum` even when no injected session is persisted, which
 * spins up MetaMask's inpage / contentscript ObjectMultiplex streams on every cold load
 * (MaxListenersExceededWarning + orphaned liveness streams — MetaMask/metamask-extension#43090).
 *
 * Defer injected **account** probes (`isAuthorized` / `getAccounts`) until a persisted injected
 * session exists or the user explicitly connects, matching {@link walletConnectWithDeferredRelay}.
 *
 * Do **not** gate `getProvider`: production `wallet_getCapabilities` (wagmi → getConnectorClient →
 * viem `client.request`) needs the EIP-1193 provider as soon as the connector is connected.
 * `connect()` clears the in-flight probe flag in `finally` before persist/`onConnect` runs;
 * returning `undefined` from `getProvider` yields `Cannot read properties of undefined (reading 'request')`.
 */
export function injectedWithDeferredReconnect(parameters?: InjectedParameters) {
  return createConnector((config) => {
    const connector = injected(parameters)(config)

    return {
      ...connector,
      async setup() {
        // Intentionally empty — see module docstring.
      },
      async connect(connectParameters) {
        markInjectedConnectStarted()
        try {
          return await connector.connect(connectParameters)
        } finally {
          markInjectedConnectEnded()
        }
      },
      async isAuthorized() {
        if (!shouldProbeInjectedConnectorOnMount()) {
          return false
        }
        return connector.isAuthorized()
      },
      async getAccounts() {
        if (!shouldProbeInjectedConnectorOnMount()) {
          return []
        }
        return connector.getAccounts()
      },
      async getProvider(getProviderParameters) {
        return connector.getProvider(getProviderParameters)
      },
    }
  })
}
