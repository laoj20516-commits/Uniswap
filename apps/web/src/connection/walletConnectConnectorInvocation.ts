import { ProviderNotFoundError } from '@wagmi/core'
import {
  handleWalletConnectLifecycleNoise,
  prepareWalletConnectFreshSession,
} from 'connection/walletConnectLifecycleCleanup'
import {
  getWalletConnectLifecycleMessage,
  isWalletConnectConnectionResetMessage,
} from 'utils/walletConnectLifecycleErrors'

/**
 * Wrap wagmi WalletConnect connector calls so stale relay sessions do not surface as
 * uncaught `Proposal expired` / `Connection request reset` during `reconnectOnMount`.
 *
 * Do **not** use for user-initiated `connect()` — converting reset → `ProviderNotFoundError`
 * aborts AppKit before the QR modal can open. Use {@link runWalletConnectUserConnect} instead.
 */
export async function invokeWalletConnectConnectorMethod<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    if (handleWalletConnectLifecycleNoise(error)) {
      throw new ProviderNotFoundError()
    }
    throw error
  }
}

/**
 * User-initiated WalletConnect `connect()`: one silent retry on `Connection request reset`
 * (cold Core init / overlapping SDK work), without mapping to `ProviderNotFoundError`.
 */
export async function runWalletConnectUserConnect<T>(
  fn: () => Promise<T>,
  options: { shouldRetry?: () => boolean } = {},
): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    const message = getWalletConnectLifecycleMessage(error)
    if (!isWalletConnectConnectionResetMessage(message) || options.shouldRetry?.() === false) {
      throw error
    }
  }
  await prepareWalletConnectFreshSession()
  return fn()
}
