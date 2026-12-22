import { PLAYWRIGHT_MOCK_WALLET } from 'components/Web3Provider/playwrightMockWallet'
import {
  wrapPlaywrightProviderForEip5792,
} from 'components/Web3Provider/playwrightEip5792MockProvider'
import { getPlaywrightWalletJsonRpcUrl } from 'uniswap/src/features/providers/playwrightRpc'
import { SwitchChainError, UserRejectedRequestError, numberToHex } from 'viem'
import { ChainNotConfiguredError } from 'wagmi'
import { mock } from 'wagmi/connectors'

/** Wagmi `mock()` requires a non-empty readonly address tuple. */
export type PlaywrightMockWalletAccounts = readonly [`0x${string}`, ...`0x${string}`[]]

function toPlaywrightMockWalletAccounts(
  accounts: readonly `0x${string}`[],
): PlaywrightMockWalletAccounts {
  if (accounts.length === 0) {
    return [PLAYWRIGHT_MOCK_WALLET]
  }
  const [first, ...rest] = accounts
  return [first, ...rest]
}

let playwrightMockWalletAccounts: PlaywrightMockWalletAccounts = [PLAYWRIGHT_MOCK_WALLET]

export function setPlaywrightMockWalletAccounts(accounts: readonly `0x${string}`[]): void {
  playwrightMockWalletAccounts = toPlaywrightMockWalletAccounts(accounts)
  if (typeof window !== 'undefined') {
    window.__pwMockWalletAccounts = [...playwrightMockWalletAccounts]
  }
}

export function getPlaywrightMockWalletAccounts(): PlaywrightMockWalletAccounts {
  return playwrightMockWalletAccounts
}

function resolveAbsolutePlaywrightWalletRpcUrl(chainId: number): string {
  const spec = getPlaywrightWalletJsonRpcUrl(chainId)
  if (spec.startsWith('http://') || spec.startsWith('https://')) {
    return spec
  }
  const origin =
    (typeof window !== 'undefined' && window.location?.origin) ||
    (process.env.REACT_APP_DOMAIN ?? 'http://localhost:3000').replace(/\/$/, '')
  return `${origin}${spec.startsWith('/') ? spec : `/${spec}`}`
}

function isUnrecognizedChainError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }
  const e = error as { code?: number; data?: { originalError?: { code?: number } } }
  return e.code === 4902 || e.data?.originalError?.code === 4902
}

/**
 * Wagmi `mock` reads `chain.rpcUrls.default.http[0]` (often direct Anvil :8545).
 * Chromium cannot reliably `fetch` that origin from the page, so wallet `sendTransaction`
 * fails under load (TokenApproval initiated, no eth_sendTransaction / wallet RPC observed).
 * Point the chain RPC at same-origin `/api/rpc` for the mock provider and **keep** it there
 * for the Playwright session (do not restore Anvil :8545 after getProvider).
 *
 * `switchChain` matches wagmi **injected** EIP-1193 closed loop (MetaMask production):
 * `wallet_switchEthereumChain` → on 4902 `wallet_addEthereumChain` → confirm `eth_chainId`.
 */
export function createPlaywrightMockConnector(options?: {
  accounts?: PlaywrightMockWalletAccounts
}): ReturnType<typeof mock> {
  const accounts = options?.accounts ?? getPlaywrightMockWalletAccounts()
  const mockConnectorFn = mock({
    features: {},
    accounts,
  })

  return (config) => {
    const connector = mockConnectorFn(config)
    const baseGetProvider = connector.getProvider.bind(connector)

    return {
      ...connector,
      // Wagmi default mock label; wallet modal E2E clicks this text.
      name: 'Mock Connector',
      async getProvider(parameters?: { chainId?: number }) {
        const { wagmiConfig } = await import('components/Web3Provider/wagmiConfig')
        const chainId = parameters?.chainId ?? wagmiConfig.chains[0]?.id ?? 1
        const chain = wagmiConfig.chains.find((c) => c.id === chainId) ?? wagmiConfig.chains[0]
        const defaultBucket = chain?.rpcUrls?.default?.http
        const proxyUrl = resolveAbsolutePlaywrightWalletRpcUrl(chainId)

        // Pin same-origin wallet RPC for the whole Playwright session. Restoring Anvil
        // after construction left sendTransaction reading :8545 and dropping approvals.
        if (defaultBucket?.length) {
          defaultBucket[0] = proxyUrl
        }

        const provider = await baseGetProvider({ chainId })
        const wrapped = wrapPlaywrightProviderForEip5792(provider)
        if (typeof window !== 'undefined') {
          window.ethereum = wrapped as typeof window.ethereum
        }
        return wrapped
      },
      async switchChain({ addEthereumChainParameter, chainId }) {
        const provider = await this.getProvider()
        const chain = config.chains.find((x) => x.id === chainId)
        if (!chain) {
          throw new SwitchChainError(new ChainNotConfiguredError())
        }

        try {
          await provider.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: numberToHex(chainId) }],
          })
          const currentChainId = Number(await provider.request({ method: 'eth_chainId' }))
          if (currentChainId === chainId) {
            config.emitter.emit('change', { chainId })
          }
          return chain
        } catch (err) {
          if (!isUnrecognizedChainError(err)) {
            if (
              err &&
              typeof err === 'object' &&
              'code' in err &&
              (err as { code?: number }).code === UserRejectedRequestError.code
            ) {
              throw new UserRejectedRequestError(err as Error)
            }
            throw new SwitchChainError(err as Error)
          }

          try {
            const { default: blockExplorer, ...blockExplorers } = chain.blockExplorers ?? {}
            let blockExplorerUrls: string[] | undefined
            if (addEthereumChainParameter?.blockExplorerUrls) {
              blockExplorerUrls = addEthereumChainParameter.blockExplorerUrls
            } else if (blockExplorer) {
              blockExplorerUrls = [
                blockExplorer.url,
                ...Object.values(blockExplorers).map((x) => x.url),
              ]
            }
            const rpcUrls = addEthereumChainParameter?.rpcUrls?.length
              ? addEthereumChainParameter.rpcUrls
              : [chain.rpcUrls.default?.http[0] ?? '']
            await provider.request({
              method: 'wallet_addEthereumChain',
              params: [
                {
                  blockExplorerUrls,
                  chainId: numberToHex(chainId),
                  chainName: addEthereumChainParameter?.chainName ?? chain.name,
                  iconUrls: addEthereumChainParameter?.iconUrls,
                  nativeCurrency: addEthereumChainParameter?.nativeCurrency ?? chain.nativeCurrency,
                  rpcUrls,
                },
              ],
            })

            let currentChainId = Number(await provider.request({ method: 'eth_chainId' }))
            if (currentChainId !== chainId) {
              await provider.request({
                method: 'wallet_switchEthereumChain',
                params: [{ chainId: numberToHex(chainId) }],
              })
              currentChainId = Number(await provider.request({ method: 'eth_chainId' }))
            }
            if (currentChainId !== chainId) {
              throw new UserRejectedRequestError(new Error('User rejected switch after adding network.'))
            }
            config.emitter.emit('change', { chainId })
            return chain
          } catch (addError) {
            throw new UserRejectedRequestError(addError as Error)
          }
        }
      },
    } as typeof connector
  }
}
