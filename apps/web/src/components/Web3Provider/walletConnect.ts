import { isWebAndroid, isWebIOS } from 'utilities/src/platform'
import { readReactAppEnvVar } from 'utilities/src/environment/env'
import { UNISWAP_APP_URL, UNISWAP_WEB_URL } from 'uniswap/src/constants/urls'
import { createConnector } from 'wagmi'
import { walletConnect } from 'wagmi/connectors'

if (process.env.REACT_APP_WALLET_CONNECT_PROJECT_ID === undefined) {
  throw new Error('REACT_APP_WALLET_CONNECT_PROJECT_ID must be a defined environment variable')
}
const WALLET_CONNECT_PROJECT_ID = <string>process.env.REACT_APP_WALLET_CONNECT_PROJECT_ID

/** dApp origin for WalletConnect `metadata.url` — align with root `.env.defaults` / `scripts/sync-domain-env.js`. */
const DOMAIN =
  process.env.REACT_APP_DOMAIN ||
  process.env.DOMAIN ||
  process.env.REACT_APP_FRONTEND_URL ||
  'http://localhost:3000'

const WC_METADATA_ICON_URL = `${UNISWAP_WEB_URL}/favicon.png`

const UNISWAP_WC_UNIVERSAL_LINK_BASE_ENV = 'REACT_APP_UNISWAP_WC_UNIVERSAL_LINK_BASE'

/**
 * HTTPS base for `{base}/wc?uri=...` (Uniswap Wallet “Uniswap Wallet” connector universal link).
 *
 * - **Default** `UNISWAP_APP_URL` (`https://uniswap.org/app`): required for **official Uniswap Wallet** (iOS/Android App Links / universal links are registered for that host).
 * - **Override** (staging / self-hosted fork): set `REACT_APP_UNISWAP_WC_UNIVERSAL_LINK_BASE` to your own verified domain **without** trailing slash, after you configure Associated Domains / Digital Asset Links for your app build. Official store Uniswap Wallet will **not** open arbitrary hosts.
 */
function resolveUniswapWalletConnectUniversalLinkBase(): string {
  const raw = readReactAppEnvVar(UNISWAP_WC_UNIVERSAL_LINK_BASE_ENV)?.trim().replace(/\/$/, '')
  return raw !== undefined && raw !== '' ? raw : UNISWAP_APP_URL
}

export const walletTypeToAmplitudeWalletType = (connectionType?: string) => {
  switch (connectionType) {
    case 'injected': {
      return 'Browser Extension'
    }
    case 'walletConnect': {
      return 'Wallet Connect'
    }
    case 'coinbaseWallet': {
      return 'Coinbase Wallet'
    }
    case 'uniswapWalletConnect': {
      return 'Wallet Connect'
    }
    case 'embeddedUniswapWallet': {
      return 'Passkey'
    }
    default: {
      return connectionType ?? 'Network'
    }
  }
}

/**
 * Shared WalletConnect / EIP-6963 metadata for wagmi connectors.
 * Relay traffic uses WSS inside the WalletConnect SDK (`wss://relay.walletconnect.*`); this file only sets projectId + metadata + Uniswap Wallet URIs.
 *
 * Reown AppKit modal tokens (`--w3m-*`, `--wui-*`) are **not** set on this object: wagmi’s
 * `walletConnect()` options do not replace global `ThemeController` theming. They are applied when
 * the app theme changes via `applyInterfaceThemeToWalletConnectModal` in `theme/walletConnectModalTheme.ts`
 * (`ThemeController.setThemeVariables` / `setThemeMode`), called from `ThemeProvider` in `theme/index.tsx`.
 * A one-time bootstrap also runs in `wagmiConfig.ts` (system light/dark) before `ThemeProvider` mounts.
 */
export const WC_PARAMS = {
  projectId: WALLET_CONNECT_PROJECT_ID,
  metadata: {
    name: 'Uniswap',
    description: 'Uniswap Interface',
    url: DOMAIN,
    icons: [WC_METADATA_ICON_URL],
  },
}

export function uniswapWalletConnect() {
  return createConnector((config) => {
    const wc = walletConnect({
      ...WC_PARAMS,
      showQrModal: false,
    })(config)

    config.emitter.on('message', ({ type, data }) => {
      if (type === 'display_uri') {
        // Emits custom wallet connect code, parseable by the Uniswap Wallet
        const uniswapWalletUri = `${resolveUniswapWalletConnectUniversalLinkBase()}/wc?uri=${data}`

        // Emits custom event to display the Uniswap Wallet URI
        window.dispatchEvent(new MessageEvent('display_uniswap_uri', { data: uniswapWalletUri }))

        // Opens deeplink to Uniswap Wallet if on mobile
        if (isWebIOS || isWebAndroid) {
          // Using window.location.href to open the deep link ensures smooth navigation and leverages OS handling for installed apps,
          // avoiding potential popup blockers or inconsistent behavior associated with window.open
          window.location.href = `uniswap://wc?uri=${encodeURIComponent(data as string)}`
        }
      }
    })

    return {
      ...wc,
      id: 'uniswapWalletConnect',
      type: 'uniswapWalletConnect',
      name: 'Uniswap Wallet',
      icon: WC_METADATA_ICON_URL,
    }
  })
}
