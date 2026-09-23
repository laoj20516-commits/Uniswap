import type { Eip1193 } from 'cypress-hardhat/lib/browser/eip1193'
import { resolveUniswapWalletGetCapabilities } from 'uniswap/src/features/smartWallet/eip7702/walletGetCapabilities'

type EthereumProviderRequestArgs = {
  readonly method: string
  readonly params?: unknown[]
}

/**
 * cypress-hardhat does not implement EIP-5792 / EIP-2255 wallet RPCs. Swap connect flows
 * still probe them; stub deterministic responses so Hardhat matches Uniswap Extension /
 * Playwright EIP-5792 capability shape (atomic + eip7702) for local production closed-loop.
 */
export function wrapHardhatProviderWithWalletParity(provider: Eip1193): Eip1193 {
  const callOriginal = provider.request.bind(provider)

  provider.request = (args: EthereumProviderRequestArgs) => {
    const { method, params } = args

    if (method === 'wallet_getCapabilities') {
      return Promise.resolve(resolveUniswapWalletGetCapabilities(params))
    }

    if (method === 'wallet_requestPermissions') {
      return callOriginal({ method: 'eth_accounts' }).then((accounts) => {
        const accts = Array.isArray(accounts) ? accounts : []
        return [
          {
            parentCapability: 'eth_accounts',
            caveats: [{ type: 'restrictReturnedAccounts', value: accts }],
          },
        ]
      })
    }

    if (method === 'wallet_signAuthorization') {
      return Promise.reject({
        code: 4200,
        message: 'wallet_signAuthorization is not supported by the Hardhat test wallet',
      })
    }

    return callOriginal(args)
  }

  return provider
}
