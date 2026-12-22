// 加载 `utilities` 的全局 `Window` 增强（如 `Cypress`），与 packages/utilities/src/index.ts 对齐。
import 'utilities'
import { createPlaywrightMockConnector } from 'components/Web3Provider/playwrightMockConnector'
import { getOrderedJsonRpcHttpUrls } from 'constants/rpcProxy'
import { injectedWithFallback } from 'components/Web3Provider/injectedWithFallback'
import { WC_PARAMS } from 'components/Web3Provider/walletConnect'
import { walletConnectWithDeferredRelay } from 'components/Web3Provider/walletConnectDeferredRelay'
import { embeddedWallet } from 'connection/EmbeddedWalletConnector'
import { getTheme } from 'theme/index'
import { applyInterfaceThemeToWalletConnectModal } from 'theme/walletConnectModalTheme'
import { UNISWAP_LOGO } from 'ui/src/assets'
import { UNISWAP_WEB_URL } from 'uniswap/src/constants/urls'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { ALL_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import type { UniverseChainInfo } from 'uniswap/src/features/chains/types'
import { isTestnetChain } from 'uniswap/src/features/chains/utils'
import { getLogger } from 'utilities/src/logger/logger'
import { type Chain, type Client, type Transport } from 'viem'
import { createClient, fallback, http } from 'viem'
import { createConfig, type CreateConnectorFn } from 'wagmi'
import { coinbaseWallet, safe } from 'wagmi/connectors'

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

// E2E webServer sets REACT_APP_PLAYWRIGHT_E2E=1; local Anvil harness sets REACT_APP_LOCAL_ANVIL_FORK
// (CRA DefinePlugin inlines static `process.env.REACT_APP_*` at compile time).
const registerPlaywrightMockConnector =
  process.env.REACT_APP_PLAYWRIGHT_E2E === '1' || process.env.REACT_APP_LOCAL_ANVIL_FORK === 'true'

function resolveWagmiConnectors(): CreateConnectorFn[] {
  const connectors: CreateConnectorFn[] = [
    injectedWithFallback(),
    walletConnectWithDeferredRelay(WC_PARAMS),
    embeddedWallet(),
    coinbaseWallet({
      appName: 'Uniswap',
      // CB SDK doesn't pass the parent origin context to their passkey site
      // Flagged to CB team and can remove UNISWAP_WEB_URL once fixed
      appLogoUrl: `${UNISWAP_WEB_URL}${UNISWAP_LOGO}`,
      reloadOnDisconnect: false,
      enableMobileWalletLink: true,
    }),
    safe(),
  ]

  // Playwright / local Anvil only (CRA inlines env at compile time; production builds omit this branch).
  if (registerPlaywrightMockConnector) {
    connectors.push(createPlaywrightMockConnector())
  }

  return connectors
}

export const wagmiConfig = createConfig({
  chains: [getChainInfo(UniverseChainId.Mainnet), ...ALL_CHAIN_IDS.map(getChainInfo)],
  connectors: resolveWagmiConnectors(),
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

// Cypress: optional Hardhat auto-connect only when Cypress sets eagerlyConnect (legacy).
// Playwright: never silent-connect — production Connect → WalletModal via harness helpers.
// Do not call connect() at module load — races hydration and uses a stale `injected()` instance.
