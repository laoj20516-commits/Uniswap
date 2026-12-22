import {
  EIP1193_ASYNC_INJECT_PROBE_MS,
  requestEip6963Providers,
  waitForEip1193Provider,
} from 'connection/eip1193Provider'
import { sanitizeWalletPersistenceBeforeHydrate } from 'connection/walletSessionCleanup'
import { isTestEnv } from 'utilities/src/environment/env'

/**
 * Run before first `WagmiProvider` mount: discover EIP-6963 wallets, wait for async `ethereum#initialized`,
 * then drop orphan injected persistence when no EIP-1193 provider exists (wagmi `reconnectOnMount` safe path).
 */
export async function bootstrapWalletPersistence(): Promise<void> {
  if (typeof window === 'undefined') {
    return
  }
  if (isTestEnv()) {
    sanitizeWalletPersistenceBeforeHydrate()
    return
  }
  requestEip6963Providers()
  await waitForEip1193Provider({ timeoutMs: EIP1193_ASYNC_INJECT_PROBE_MS })
  sanitizeWalletPersistenceBeforeHydrate()
}
