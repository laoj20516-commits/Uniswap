/**
 * Jest replacements for `wagmi/connectors` factories: same contract as @wagmi/core injected connector
 * (`getProvider` → `window.ethereum`, optional `eth_accounts` / `eth_chainId`), without loading
 * WalletConnect / node-fetch chains.
 *
 * Owns inventory category **B/C** connector shell: returns a real wagmi `Connector` (emitter + uid)
 * without `as unknown as Connector`.
 *
 * @see node_modules/@wagmi/core/dist/esm/connectors/injected.js (`getProvider`, `isAuthorized`)
 */
import { ProviderNotFoundError } from '@wagmi/core'
import { createEmitter, uid } from '@wagmi/core/internal'
import type { Connector } from 'wagmi'
import { getAddress, numberToHex } from 'viem'

type EIP1193RequestProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void
  on?: (event: string, handler: (...args: unknown[]) => void) => void
  off?: (event: string, handler: (...args: unknown[]) => void) => void
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function normalizeInjectedProvider(eth: unknown): EIP1193RequestProvider | undefined {
  if (!eth || typeof eth !== 'object') {
    return undefined
  }
  const provider = eth as EIP1193RequestProvider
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

/**
 * Build a wagmi `Connector` usable in Jest account mocks and config stubs.
 * Uses `@wagmi/core/internal` `createEmitter` + `uid` so the value is a real `Connector`
 * (not `as unknown as Connector`).
 */
export function buildJestWagmiConnector(
  _config: unknown,
  meta: Readonly<{ id: string; name: string; type: string }>,
): Connector {
  const connectorUid = uid()
  const emitter = createEmitter(connectorUid)

  const connector = {
    id: meta.id,
    name: meta.name,
    type: meta.type,
    uid: connectorUid,
    emitter,

    async setup() {},

    /** Same idea as `injected`’s getProvider: jsdom has `window`, usually no `ethereum`. */
    async getProvider(_parameters?: { chainId?: number }): Promise<EIP1193RequestProvider | undefined> {
      if (typeof window === 'undefined') {
        return undefined
      }
      return normalizeInjectedProvider(window.ethereum)
    },

    async getAccounts() {
      const provider = await this.getProvider()
      if (!provider) {
        throw new ProviderNotFoundError()
      }
      const accounts = await provider.request({ method: 'eth_accounts' })
      if (!isStringArray(accounts)) {
        return []
      }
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
        const accounts = await provider.request({ method: 'eth_accounts' })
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
      const rawAccounts = await provider.request({
        method: isReconnecting ? 'eth_accounts' : 'eth_requestAccounts',
      })
      if (!isStringArray(rawAccounts) || rawAccounts.length === 0) {
        throw new ProviderNotFoundError()
      }
      const accounts = rawAccounts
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

    // Required CreateConnectorFn provider listeners (Jest no-ops / emitter fan-out).
    onAccountsChanged(_accounts: string[]) {},
    onChainChanged(_chainId: string) {},
    onDisconnect(_error?: Error) {},
  }

  // CreateConnectorFn return + emitter/uid is exactly Connector; assert once (no `unknown`).
  return connector as Connector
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
