import { Web3Provider, type JsonRpcSigner } from '@ethersproject/providers'
import type { Chain, Client, Transport } from 'viem'

/** Network object passed to `@ethersproject/providers` `Web3Provider` constructor. */
export type EthersWeb3Network = {
  chainId: number
  name: string
  ensAddress?: string
}

export function buildEthersWeb3Network(
  chain?: Chain | null,
  chainIdFallback?: number,
): EthersWeb3Network | undefined {
  if (chain) {
    return {
      chainId: chain.id,
      name: chain.name,
      ensAddress: chain.contracts?.ensRegistry?.address,
    }
  }
  if (chainIdFallback !== undefined) {
    return { chainId: chainIdFallback, name: 'Unsupported' }
  }
  return undefined
}

/** Viem client with `chain` + `transport` (wagmi `useConnectorClient` / `useClient` data). */
export type ViemClientWithTransport = Client<Transport, Chain>

export type ViemClientToWeb3ProviderOptions = {
  /** Used when `client.chain` is missing (disconnected read-only client). */
  chainIdFallback?: number
  /** Optional cache keyed by viem `Client` instance (web `useEthersProvider` uses this). */
  cache?: WeakMap<Client, Web3Provider>
}

/**
 * Builds an ethers v5 `Web3Provider` backed by the wallet's viem transport.
 * Production: `apps/web` `useEthersProvider` / `useEthersWeb3Provider`, saga `getProvider()`.
 */
export function viemClientToWeb3Provider(
  client?: ViemClientWithTransport | null,
  options?: ViemClientToWeb3ProviderOptions,
): Web3Provider | undefined {
  if (!client) {
    return undefined
  }

  const network = buildEthersWeb3Network(client.chain, options?.chainIdFallback)
  if (!network) {
    return undefined
  }

  const cache = options?.cache
  if (cache?.has(client)) {
    return cache.get(client)
  }

  const provider = new Web3Provider(client.transport, network)
  cache?.set(client, provider)
  return provider
}

/**
 * ethers v5 `JsonRpcSigner` for the connected wallet account.
 * Production: `apps/web` `useEthersSigner` → `UniswapContext` / permit flows.
 */
export function viemClientToJsonRpcSigner(
  client?: ViemClientWithTransport | null,
): JsonRpcSigner | undefined {
  const account = client?.account
  if (!client?.chain || !account) {
    return undefined
  }

  const provider = viemClientToWeb3Provider(client)
  if (!provider) {
    return undefined
  }

  return provider.getSigner(account.address)
}
