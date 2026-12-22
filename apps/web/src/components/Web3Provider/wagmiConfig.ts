// 加载 `utilities` 的全局 `Window` 增强（如 `Cypress`），与 packages/utilities/src/index.ts 对齐。
import 'utilities'
import { coinbaseWalletWithSafeAuth } from 'components/Web3Provider/coinbaseWalletWithSafeAuth'
import { getOrderedJsonRpcHttpUrls } from 'constants/rpcProxy'
import { injectedWithFallback } from 'components/Web3Provider/injectedWithFallback'
import { WC_PARAMS } from 'components/Web3Provider/walletConnect'
import { embeddedWallet } from 'connection/EmbeddedWalletConnector'
import { getTheme } from 'theme/index'
import { applyInterfaceThemeToWalletConnectModal } from 'theme/walletConnectModalTheme'
import { UNISWAP_LOGO } from 'ui/src/assets'
import { UNISWAP_WEB_URL } from 'uniswap/src/constants/urls'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { ALL_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import type { UniverseChainInfo } from 'uniswap/src/features/chains/types'
import { isTestnetChain } from 'uniswap/src/features/chains/utils'
import { isPlaywrightEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'
import { type Chain, type Client, type Transport } from 'viem'
import { createClient, fallback, http } from 'viem'
import { createConfig } from 'wagmi'
import { connect } from 'wagmi/actions'
import { injected, mock, safe, walletConnect } from 'wagmi/connectors'

declare module 'wagmi' {
  interface LocalRegister {
    config: typeof wagmiConfig
  }
}

/** 默认直连 RPC；`REACT_APP_RPC_USE_BACKEND_PROXY=true` 时为 `/api/rpc?chainId=...`。 */
export const orderedTransportUrls = (chain: { id: number }): string[] => {
  return getOrderedJsonRpcHttpUrls(chain.id)
}

/**
 * Sync Reown AppKit CSS variables once at wagmi module load — before React `ThemeProvider` runs.
 * Covers bare HTML / Storybook / tests that mount WalletConnect without wrapping `ThemeProvider`.
 * Uses `prefers-color-scheme` only; the real user theme still comes from `ThemeProvider`’s
 * `useLayoutEffect` → `applyInterfaceThemeToWalletConnectModal` (overwrites this when the app shell mounts).
 */
export function applyWalletConnectModalThemeBootstrap(): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    const darkMode = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? false
    applyInterfaceThemeToWalletConnectModal(getTheme(darkMode))
  } catch {
    // ThemeController may be unavailable; same tolerance as applyInterfaceThemeToWalletConnectModal.
  }
}

applyWalletConnectModalThemeBootstrap()

const baseConnectors = [
  injectedWithFallback(),
  walletConnect(WC_PARAMS),
  embeddedWallet(),
  coinbaseWalletWithSafeAuth({
    appName: 'Uniswap',
    // CB SDK doesn't pass the parent origin context to their passkey site
    // Flagged to CB team and can remove UNISWAP_WEB_URL once fixed
    appLogoUrl: `${UNISWAP_WEB_URL}${UNISWAP_LOGO}`,
    reloadOnDisconnect: false,
    enableMobileWalletLink: true,
  }),
  safe(),
]

// Only add mock connector in Playwright environment
const connectors = isPlaywrightEnv()
  ? [
      ...baseConnectors,
      mock({
        features: {},
        accounts: ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'],
      }),
    ]
  : baseConnectors

export const wagmiConfig = createConfig({
  chains: [getChainInfo(UniverseChainId.Mainnet), ...ALL_CHAIN_IDS.map(getChainInfo)],
  connectors,
  client({ chain }) {
    const chainInfo = chain as UniverseChainInfo
    const transportUrls = orderedTransportUrls(chainInfo).map((url) =>
      http(url, { onFetchResponse: (response) => onFetchResponse(response, chainInfo as Chain, url) }),
    )
    return createClient({
      chain: chainInfo,
      batch: { multicall: true },
      pollingInterval: 12_000,
      transport: fallback(transportUrls),
    }) as Client<Transport, UniverseChainInfo>
  },
})

const onFetchResponse = (response: Response, chain: Chain, url: string) => {
  if (response.status !== 200) {
    const message = `RPC provider returned non-200 status: ${response.status}`

    // only warn for testnet chains
    if (isTestnetChain(chain.id)) {
      getLogger().warn('wagmiConfig.ts', 'client', message, {
        extra: {
          chainId: chain.id,
          url,
        },
      })
    } else {
      // log errors for mainnet chains so we can fix them
      getLogger().error(new Error(message), {
        extra: {
          chainId: chain.id,
          url,
        },
        tags: {
          file: 'wagmiConfig.ts',
          function: 'client',
        },
      })
    }
  }
}

// Automatically connect if running in Cypress environment
if (typeof window !== 'undefined' && window.Cypress?.eagerlyConnect) {
  connect(wagmiConfig, { connector: injected() })
}

const isEagerlyConnect = !window.location.search.includes('eagerlyConnect=false')

// Automatically connect if running in Playwright environment
if (isPlaywrightEnv() && isEagerlyConnect) {
  // setTimeout is needed to avoid disconnection
  setTimeout(() => {
    connect(wagmiConfig, {
      connector: mock({
        features: {},
        accounts: ['0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'],
      }),
    })
  }, 1)
}
