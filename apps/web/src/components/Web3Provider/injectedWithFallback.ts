import INJECTED_LIGHT_ICON from 'assets/wallets/browser-wallet-light.svg'
import METAMASK_ICON from 'assets/wallets/metamask-icon.svg'
import { createConnector } from 'wagmi'
import { injectedWithDeferredReconnect } from 'components/Web3Provider/injectedWithDeferredReconnect'

export function injectedWithFallback() {
  return createConnector((config) => {
    const injectedConnector = injectedWithDeferredReconnect()(config)

    return {
      ...injectedConnector,
      connect(...params) {
        if (!window.ethereum) {
          window.open('https://metamask.io/', 'inst_metamask')
        }
        return injectedConnector.connect(...params)
      },
      get icon() {
        return !window.ethereum || window.ethereum?.isMetaMask ? METAMASK_ICON : INJECTED_LIGHT_ICON
      },
      get name() {
        return !window.ethereum
          ? 'Install MetaMask'
          : window.ethereum?.isMetaMask
          ? 'MetaMask'
          : 'Browser Wallet'
      },
    }
  })
}
