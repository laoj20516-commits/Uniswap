import { isPlaywrightEnv } from 'utilities/src/environment/env'
import { getRpcProxyUrl, readReactAppRpcEnv } from 'uniswap/src/features/providers/rpcUrls'

/**
 * Playwright wallet JSON-RPC URL (mock connector reads `chain.rpcUrls`, not `orderedTransportUrls`).
 * Keep in a leaf module to avoid `chainInfo` ↔ `rpcUrls` cycles.
 *
 * Uses {@link readReactAppRpcEnv} (CRA static + dynamic) so `/api/rpc` proxy is inlined in E2E bundles.
 */

/** Same-origin proxy for browser wallet traffic; direct Anvil for backend-only env vars. */
export function getPlaywrightWalletJsonRpcUrl(chainId: number): string {
  // Chromium cannot reliably wallet-fetch Anvil `:8545` — Playwright E2E must use same-origin `/api/rpc`.
  if (readReactAppRpcEnv('REACT_APP_RPC_USE_BACKEND_PROXY') === 'true' || isPlaywrightEnv()) {
    return getRpcProxyUrl(chainId)
  }
  if (chainId === 1) {
    return readReactAppRpcEnv('REACT_APP_LOCAL_ANVIL_RPC_1') || 'http://127.0.0.1:8545'
  }
  if (chainId === 8453) {
    return readReactAppRpcEnv('REACT_APP_LOCAL_ANVIL_RPC_8453') || getRpcProxyUrl(chainId)
  }
  return getRpcProxyUrl(chainId)
}
