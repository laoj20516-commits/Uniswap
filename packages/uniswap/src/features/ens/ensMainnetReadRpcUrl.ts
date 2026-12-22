import { providers } from 'ethers/lib/ethers'
import { RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'
import { createEthersProvider } from 'uniswap/src/features/providers/createEthersProvider'
import {
  getOrderedJsonRpcHttpUrls,
  isBackendRpcProxyEnabled,
} from 'uniswap/src/features/providers/rpcUrls'
import { isBrowserDomAvailable } from 'utilities/src/environment'

/**
 * Ethereum mainnet ENS reads (ethers `AbortableJsonRpcProvider` + viem) **always** use
 * public mainnet URL ordering aligned with {@link createEthersProvider}(mainnet, {@link RPCType.Public}).
 * Private RPC / Flashbots are never used for ENS resolution.
 */

/** @returns Always `RPCType.Public`; private routing is not used for ENS reads. */
export function getEnsMainnetRpcTypeForReads(): RPCType {
  return RPCType.Public
}

function readJsonRpcConnectionUrl(provider: providers.JsonRpcProvider): string {
  const conn = provider.connection as string | { url: string }
  return typeof conn === 'string' ? conn : conn.url
}

/**
 * Ordered HTTP(S) URLs for mainnet ENS JSON-RPC (primary + public fallbacks).
 * Same prefer-proxy gate as {@link createEthersProvider}; when proxy is off, includes the full
 * public list so a single dead Infura hop cannot stall reverse ENS forever.
 */
export function resolveMainnetEnsReadHttpUrls(): string[] {
  const preferBackendProxy = isBrowserDomAvailable() && isBackendRpcProxyEnabled()
  const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Mainnet, preferBackendProxy).filter(
    (url): url is string => Boolean(url),
  )
  return [...new Set(urls)]
}

/**
 * Primary HTTP(S) URL for mainnet ENS JSON-RPC — aligned with
 * `createEthersProvider(UniverseChainId.Mainnet, RPCType.Public)`.
 */
export function resolveMainnetEnsReadHttpUrl(): string | null {
  try {
    const provider = createEthersProvider(UniverseChainId.Mainnet, RPCType.Public)
    if (!provider) {
      return null
    }
    return readJsonRpcConnectionUrl(provider)
  } catch {
    return null
  }
}
