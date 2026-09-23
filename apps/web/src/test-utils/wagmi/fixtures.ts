import type { Connector } from 'wagmi'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'

/**
 * Deterministic wagmi Connector stubs for Jest (WalletModal ordering, connect UI).
 * Ids/types match production {@link CONNECTION_PROVIDER_IDS} / EIP-6963 RDNS — not live
 * `injected()` factories (those need a browser provider and unstable ids in jsdom).
 */
function stubConnector(partial: Pick<Connector, 'id' | 'name' | 'type'> & Partial<Connector>): Connector {
  return partial as Connector
}

/** Generic injected fallback (`window.ethereum` without EIP-6963 announce). */
export const INJECTED_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID,
  name: 'Install MetaMask',
  type: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_TYPE,
})

/** MetaMask EIP-6963 injector — production RDNS `io.metamask`. */
export const METAMASK_INJECTED_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.METAMASK_RDNS,
  name: 'Install MetaMask',
  type: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_TYPE,
})

export const COINBASE_INJECTED_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.COINBASE_RDNS,
  name: 'Install Coinbase',
  type: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_TYPE,
})

export const COINBASE_SDK_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID,
  name: 'Coinbase Wallet',
  type: 'coinbaseWallet',
})

export const UNISWAP_MOBILE_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID,
  name: 'Uniswap Wallet',
  type: 'uniswapWalletConnect',
})

export const UNISWAP_EXTENSION_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.UNISWAP_EXTENSION_RDNS,
  name: 'Uniswap Extension',
  type: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_TYPE,
})

export const WALLET_CONNECT_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID,
  name: 'WalletConnect',
  type: 'walletConnect',
  getProvider: () => {
    return Promise.resolve({ modal: { setTheme: jest.fn() } })
  },
})

export const EMBEDDED_WALLET_CONNECTOR = stubConnector({
  id: CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID,
  name: 'Uniswap Wallet',
  type: 'embeddedUniswapWallet',
})
