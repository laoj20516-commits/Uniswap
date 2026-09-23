import { ProviderNotFoundError } from '@wagmi/core'
import {
  markWalletConnectConnectEnded,
  markWalletConnectConnectStarted,
  shouldInitializeWalletConnectRelay as shouldInitWalletConnectRelay,
} from 'connection/walletConnectRelayInitPolicy'
import {
  invokeWalletConnectConnectorMethod,
  runWalletConnectUserConnect,
} from 'connection/walletConnectConnectorInvocation'
import { createConnector } from 'wagmi'
import { walletConnect, type WalletConnectParameters } from 'wagmi/connectors'

/**
 * True while the user explicitly chose WalletConnect in the connect flow (no persisted session yet).
 */
let walletConnectUserInitiatedConnect = false

type WalletConnectConnectResult = {
  accounts: readonly `0x${string}`[]
  chainId: number
}

/** Coalesce overlapping wagmi/AppKit `connect()` calls (second call resets the first pairing). */
let walletConnectConnectPromise: Promise<WalletConnectConnectResult> | null = null

/** Test-only: reset module connect flag between cases. */
// eslint-disable-next-line import/no-unused-modules -- used in walletConnectDeferredRelay.test.ts (CRA ESLint does not count test imports)
export function resetWalletConnectDeferredRelayStateForTests(): void {
  walletConnectUserInitiatedConnect = false
  walletConnectConnectPromise = null
}

/**
 * wagmi registers every connector at config creation and calls `setup()` immediately.
 * The stock WalletConnect connector's `setup()` → `getProvider()` → `EthereumProvider.init()` opens the
 * relay WebSocket even when the user never picks WalletConnect. `reconnectOnMount` also probes
 * `getProvider()` on each connector. Defer Core/relay until a persisted session exists or the user
 * explicitly connects via WalletConnect.
 *
 * Lifecycle rejections (`Proposal expired`, `Connection request reset`) are recovered at the connector
 * boundary: persistence is cleared and callers see `ProviderNotFoundError` instead of an uncaught SDK throw.
 */
export function walletConnectWithDeferredRelay(parameters: WalletConnectParameters) {
  return createConnector((config) => {
    const connector = walletConnect(parameters)(config)

    return {
      ...connector,
      async setup() {
        // Intentionally empty — see module docstring.
      },
      async connect(connectParameters) {
        if (walletConnectConnectPromise) {
          return walletConnectConnectPromise
        }
        walletConnectUserInitiatedConnect = true
        markWalletConnectConnectStarted()
        walletConnectConnectPromise = runWalletConnectUserConnect(() =>
          connector.connect(connectParameters),
        ).finally(() => {
          markWalletConnectConnectEnded()
          walletConnectUserInitiatedConnect = false
          walletConnectConnectPromise = null
        })
        return walletConnectConnectPromise
      },
      async getProvider(getProviderParameters) {
        if (!shouldInitWalletConnectRelay(walletConnectUserInitiatedConnect)) {
          throw new ProviderNotFoundError()
        }
        return invokeWalletConnectConnectorMethod(() => connector.getProvider(getProviderParameters))
      },
      async isAuthorized() {
        if (!shouldInitWalletConnectRelay(walletConnectUserInitiatedConnect)) {
          return false
        }
        return invokeWalletConnectConnectorMethod(() => connector.isAuthorized())
      },
      async disconnect() {
        if (!shouldInitWalletConnectRelay(walletConnectUserInitiatedConnect)) {
          return
        }
        try {
          await invokeWalletConnectConnectorMethod(() => connector.disconnect())
        } catch (error) {
          if (error instanceof ProviderNotFoundError) {
            return
          }
          throw error
        }
      },
    }
  })
}
