/**
 * Jest replacements for `wagmi/connectors` factories: same contract as @wagmi/core injected connector
 * (`getProvider` → `window.ethereum`, optional `eth_accounts` / `eth_chainId`), without loading
 * WalletConnect / node-fetch chains.
 *
 * @see node_modules/@wagmi/core/dist/esm/connectors/injected.js (`getProvider`, `isAuthorized`)
 */
import { ProviderNotFoundError } from '@wagmi/core'
import { getAddress, numberToHex } from 'viem'

type EIP1193Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void
  on?: (event: string, handler: (...args: unknown[]) => void) => void
  off?: (event: string, handler: (...args: unknown[]) => void) => void
}

function normalizeInjectedProvider(eth: unknown): EIP1193Provider | undefined {
  if (!eth || typeof eth !== 'object') {
    return undefined
  }
  const provider = eth as EIP1193Provider
  if (typeof provider.request !== 'function') {
    return undefined
  }
  // Align with injected connector: non-conforming wallets get a noop removeListener.
  if (!provider.removeListener) {
    if ('off' in provider && typeof provider.off === 'function') {
      provider.removeListener = (event, handler) => {
        provider.off?.(event, handler)
      }
    } else {
      provider.removeListener = () => {}
    }
  }
  return provider
}

export function buildJestWagmiConnector(
  _config: unknown,
  meta: Readonly<{ id: string; name: string; type: string }>,
) {
  return {
    id: meta.id,
    name: meta.name,
    type: meta.type,

    async setup() {},

    /** Same idea as `injected`’s getProvider: jsdom has `window`, usually no `ethereum`. */
    async getProvider(_parameters?: { chainId?: number }): Promise<EIP1193Provider | undefined> {
      if (typeof window === 'undefined') {
        return undefined
      }
      const ethereum = (window as unknown as { ethereum?: unknown }).ethereum
      return normalizeInjectedProvider(ethereum)
    },

    async getAccounts() {
      const provider = await this.getProvider()
      if (!provider) {
        throw new ProviderNotFoundError()
      }
      const accounts = (await provider.request({ method: 'eth_accounts' })) as string[]
      return accounts.map((x) => getAddress(x))
    },

    async getChainId() {
      const provider = await this.getProvider()
      if (!provider) {
        throw new ProviderNotFoundError()
      }
      const hexChainId = await provider.request({ method: 'eth_chainId' })
      return Number(hexChainId)
    },

    async isAuthorized() {
      const provider = await this.getProvider()
      if (!provider) {
        return false
      }
      try {
        const accounts = (await provider.request({ method: 'eth_accounts' })) as unknown
        return Array.isArray(accounts) && accounts.length > 0
      } catch {
        return false
      }
    },

    async connect({ chainId, isReconnecting }: { chainId?: number; isReconnecting?: boolean } = {}) {
      const provider = await this.getProvider()
      if (!provider) {
        throw new ProviderNotFoundError()
      }
      let accounts: string[] = []
      if (isReconnecting) {
        accounts = (await provider.request({ method: 'eth_accounts' })) as string[]
      } else {
        accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[]
      }
      if (!accounts?.length) {
        throw new ProviderNotFoundError()
      }
      let currentChainId = await this.getChainId()
      if (chainId !== undefined && currentChainId !== chainId) {
        await provider
          .request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: numberToHex(chainId) }],
          })
          .catch(() => undefined)
        currentChainId = await this.getChainId()
      }
      return {
        accounts: accounts.map((x) => getAddress(x)),
        chainId: currentChainId,
      }
    },

    async disconnect() {
      const provider = await this.getProvider()
      if (!provider) {
        throw new ProviderNotFoundError()
      }
    },
  }
}

function connectorFactory(meta: Readonly<{ id: string; name: string; type: string }>) {
  return (..._parameters: unknown[]) => (config: unknown) => buildJestWagmiConnector(config, meta)
}

export const jestInjectedConnector = connectorFactory({
  id: 'injected',
  name: 'Injected',
  type: 'injected',
})

export const jestWalletConnectConnector = connectorFactory({
  id: 'walletConnect',
  name: 'WalletConnect',
  type: 'walletConnect',
})

/** Align with `@wagmi/connectors` `coinbaseWallet()` → `id: 'coinbaseWalletSDK'` and `CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID`. */
export const jestCoinbaseWalletConnector = connectorFactory({
  id: 'coinbaseWalletSDK',
  name: 'Coinbase Wallet',
  type: 'coinbaseWallet',
})

export const jestSafeConnector = connectorFactory({
  id: 'safe',
  name: 'Safe',
  type: 'safe',
})

export const jestMockConnector = connectorFactory({
  id: 'mock',
  name: 'Mock',
  type: 'mock',
})

// Hook-level return shapes (`useAccount`, `useWalletClient`, `useReadContract`, …) live in
// `test-utils/wagmiHookTestDoubles.ts` (full TanStack Query fields + `createJestConnectorForWagmiAccountMock`).
