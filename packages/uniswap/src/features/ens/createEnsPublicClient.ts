import { createPublicClient, http, type PublicClient } from 'viem'
import { mainnet } from 'viem/chains'
import { resolveMainnetEnsReadHttpUrl } from 'uniswap/src/features/ens/ensMainnetReadRpcUrl'

export type CreateMainnetEnsPublicClientOptions = {
  /** Passed to `fetch`; aligns RPC lifetime with TanStack Query cancellation (`cancelQueries`). */
  signal?: AbortSignal
}

/** Public client on Ethereum L1 — ENS registry / Universal Resolver always live on mainnet. */
export function createMainnetEnsPublicClient(
  options?: CreateMainnetEnsPublicClientOptions,
): PublicClient | null {
  const url = resolveMainnetEnsReadHttpUrl()
  if (!url) {
    return null
  }
  const transportOpts = options?.signal ? { fetchOptions: { signal: options.signal } } : {}
  return createPublicClient({
    chain: mainnet,
    transport: http(url, transportOpts),
  })
}
