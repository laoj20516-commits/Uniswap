import { providers } from 'ethers/lib/ethers'
import { RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'
import { createEthersProvider } from 'uniswap/src/features/providers/createEthersProvider'

/**
 * Ethereum mainnet ENS reads (ethers `AbortableJsonRpcProvider` + viem) **always** use
 * {@link createEthersProvider}(mainnet, {@link RPCType.Public}) — same URL ordering as other
 * wallet public mainnet reads (including same-origin `/api/rpc` when enabled). This avoids
 * coupling ENS resolution to private RPC keys / Flashbots read experiments.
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
 * HTTP(S) URL used for mainnet ENS JSON-RPC (ethers `AbortableJsonRpcProvider` + viem `http` transport).
 * Always aligned with `createEthersProvider(UniverseChainId.Mainnet, RPCType.Public)`.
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
