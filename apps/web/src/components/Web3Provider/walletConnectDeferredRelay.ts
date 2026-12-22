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
import { onWalletConnectRelayOriginRejected } from 'connection/walletConnectRelayFailureGuard'
import { WalletConnectOriginNotAllowedError } from 'utils/walletConnectRelayErrors'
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

function hasClosableModal(provider: unknown): provider is { modal: { close: () => void } } {
  if (typeof provider !== 'object' || provider === null || !('modal' in provider)) {
    return false
  }
  const { modal } = provider
  return typeof modal === 'object' && modal !== null && 'close' in modal && typeof modal.close === 'function'
}

/** Closing the QR modal makes `EthereumProvider.connect()` abort its pairing attempt. */
async function closeWalletConnectQrModal(getProvider: () => Promise<unknown>): Promise<void> {
  try {
    const provider = await getProvider()
    if (hasClosableModal(provider)) {
      provider.modal.close()
    }
  } catch {
    // Provider never initialized — there is no modal to close.
  }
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
 *
 * When the relay rejects the page origin (close code 3000) the SDK never settles `connect()` on its own:
 * the QR modal shows "Unable to connect" and the wallet menu spins forever. The connect is failed with
 * `WalletConnectOriginNotAllowedError` and the QR modal is closed instead.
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

        let originRejected = false
        let rejectOnOriginRejected: (error: Error) => void = () => undefined
        const originRejectedPromise = new Promise<never>((_, reject) => {
          rejectOnOriginRejected = reject
        })
        const stopWatchingOrigin = onWalletConnectRelayOriginRejected(() => {
          if (originRejected) {
            return
          }
          originRejected = true
          rejectOnOriginRejected(
            new WalletConnectOriginNotAllowedError(typeof window === 'undefined' ? undefined : window.location.origin),
          )
          void closeWalletConnectQrModal(() => connector.getProvider())
        })

        const sdkConnect = runWalletConnectUserConnect(() => connector.connect(connectParameters), {
          shouldRetry: () => !originRejected,
        })
        // After an origin rejection the SDK promise still settles later ("Connection request reset").
        sdkConnect.catch(() => undefined)

        walletConnectConnectPromise = Promise.race([sdkConnect, originRejectedPromise]).finally(() => {
          stopWatchingOrigin()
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
