import { isWebAndroid, isWebIOS } from 'utilities/src/platform'
import { isLoopbackBrowserHostname } from 'utilities/src/environment/browserDom'
import { isDevEnv } from 'utilities/src/environment/env'
import {
  readReactAppEnvVar,
  readReactAppEnvVarRequired,
} from 'utilities/src/environment/reactAppRuntimeEnv'
import { UNISWAP_APP_URL, UNISWAP_WEB_URL } from 'uniswap/src/constants/urls'
import { createConnector } from 'wagmi'
import { walletConnect } from 'wagmi/connectors'

function getWalletConnectProjectIdOrThrow(): string {
  return readReactAppEnvVarRequired(
    'REACT_APP_WALLET_CONNECT_PROJECT_ID',
    'REACT_APP_WALLET_CONNECT_PROJECT_ID must be a defined environment variable',
  )
}

/** dApp origin for WalletConnect `metadata.url` — align with root `.env.defaults` / `scripts/sync-domain-env.js`. */
const DOMAIN =
  readReactAppEnvVar('REACT_APP_DOMAIN') ||
  process.env.DOMAIN ||
  readReactAppEnvVar('REACT_APP_FRONTEND_URL') ||
  'http://localhost:3000'

/**
 * WalletConnect / Reown requires `metadata.url` to match the page origin.
 * Prefer `window.location.origin` in the browser (LAN / WSL / Docker hosts included);
 * fall back to configured DOMAIN only when no document origin is available (SSR / tests).
 */
// eslint-disable-next-line import/no-unused-modules -- used in walletConnect.metadataUrl.test.ts (CRA ESLint does not count test imports)
export function resolveWalletConnectMetadataUrl(locationOrigin?: string): string {
  const resolved =
    locationOrigin ?? (typeof window !== 'undefined' ? window.location.origin : undefined)
  if (typeof resolved === 'string' && resolved.length > 0) {
    return resolved.replace(/\/$/, '')
  }
  return DOMAIN.replace(/\/$/, '')
}

/** CRA dev server path：setupProxy + craco 将 WSS 转发到 relay.walletconnect.org（仅显式开启代理时使用）。 */
const WC_RELAY_DEV_PATH = '/wc-relay'

/**
 * 自定义 WalletConnect Sign Client relay WebSocket（`EthereumProvider` / wagmi `relayUrl`）。
 *
 * **不要默认走同源 `/wc-relay`：** SDK 用 `relayUrl` 参与签发 relay JWT 的 `aud`。浏览器连的是
 * `ws://localhost…/wc-relay` 时 `aud` 为该地址，而上游 `wss://relay.walletconnect.org` 校验的是官方 relay
 * 的 audience → 连接会被 **3000 JWT validation error: Invalid audience** 关闭（见 WalletConnect monorepo #3042
 * 同类问题：relay URL 与签发时不一致）。
 *
 * - `REACT_APP_WALLETCONNECT_RELAY_WS_URL`：非空则使用该 URL（会去掉末尾 `/`，避免 relay 拒收）。
 * - `REACT_APP_WALLETCONNECT_RELAY_PROXY=1` 且为 development + localhost/127.0.0.1：才使用同源
 *   `ws(s)://{host}/wc-relay`（仍可能与当前 SDK 的 JWT 策略不兼容，仅保留给特殊网络实验）。
 * - 默认：不传 `relayUrl`，由 SDK 直连 `wss://relay.walletconnect.org`（JWT 与 relay 一致，可正常连接）。
 */
function resolveWalletConnectRelayUrl(): string | undefined {
  const explicit = readReactAppEnvVar('REACT_APP_WALLETCONNECT_RELAY_WS_URL')?.trim()
  if (explicit) {
    return explicit.replace(/\/+$/, '')
  }
  if (readReactAppEnvVar('REACT_APP_WALLETCONNECT_RELAY_PROXY') !== '1') {
    return undefined
  }
  if (!isDevEnv() || typeof window === 'undefined') {
    return undefined
  }
  if (!isLoopbackBrowserHostname(window.location.hostname)) {
    return undefined
  }
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${window.location.host}${WC_RELAY_DEV_PATH}`
}

function getWalletConnectRelayParams(): { relayUrl?: string } {
  const relayUrl = resolveWalletConnectRelayUrl()
  return relayUrl ? { relayUrl } : {}
}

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
 * Relay 默认由 SDK 直连 `wss://relay.walletconnect.org`；同源 `/wc-relay` 仅当 `REACT_APP_WALLETCONNECT_RELAY_PROXY=1`（见 `resolveWalletConnectRelayUrl`）。
 *
 * Reown AppKit modal tokens (`--w3m-*`, `--wui-*`) are **not** set on this object: wagmi’s
 * `walletConnect()` options do not replace global `ThemeController` theming. They are applied when
 * the app theme changes via `applyInterfaceThemeToWalletConnectModal` in `theme/walletConnectModalTheme.ts`
 * (`ThemeController.setThemeVariables` / `setThemeMode`), called from `ThemeProvider` in `theme/index.tsx`.
 * A one-time bootstrap also runs in `wagmiConfig.ts` (system light/dark) before `ThemeProvider` mounts.
 */
export const WC_PARAMS = {
  projectId: getWalletConnectProjectIdOrThrow(),
  metadata: {
    name: 'Uniswap',
    description: 'Uniswap Interface',
    url: resolveWalletConnectMetadataUrl(),
    icons: [WC_METADATA_ICON_URL],
  },
  ...getWalletConnectRelayParams(),
}

/** Optional wagmi connector (Uniswap Wallet URI / deeplink); not wired in `wagmiConfig` today. */
// eslint-disable-next-line import/no-unused-modules -- exported for forks / extension wiring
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
