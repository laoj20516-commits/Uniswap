/**
 * Normalize tokenProjects fields to match official interface gateway semantics
 * (display names, upstream CDN logos — not dev image-proxy or trustwallet fallbacks).
 */
import { PUBLIC_WEB_ROOT_PATH_PREFIX } from 'utilities/src/format/webMirrorPath.js'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string.js'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv.js'
import { normalizeTokenLogoUrl, unwrapImageProxyUrl } from 'utilities/src/tokens/tokenLogoUrl.js'

export { unwrapImageProxyUrl }

/** Official gateway / app display names (not on-chain ERC-20 `name()` strings like USD//C). */
const OFFICIAL_DISPLAY_NAME_BY_SYMBOL: Readonly<Record<string, string>> = {
  ETH: 'Ether',
  WETH: 'Wrapped Ether',
  USDC: 'USD Coin',
  USDT: 'Tether USD',
  WBTC: 'Wrapped BTC',
  DAI: 'Dai Stablecoin',
  MATIC: 'Polygon',
  POL: 'Polygon',
  BNB: 'BNB',
  AVAX: 'Avalanche',
  CELO: 'Celo',
}

const OFFICIAL_CDN_HOSTS = [
  'assets.coingecko.com',
  'coin-images.coingecko.com',
  'raw.githubusercontent.com',
  'token-icons.s3.amazonaws.com',
  'ipfs.io',
  'cloudflare-ipfs.com',
  'didcmo2jyrnku.cloudfront.net',
] as const

export function isTrustWalletAssetsLogoUrl(url: string): boolean {
  return url.includes('trustwallet/assets')
}

export function isOfficialCdnLogoUrl(url: string): boolean {
  try {
    const u = new URL(url.trim())
    return OFFICIAL_CDN_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))
  } catch {
    return false
  }
}

/**
 * Local `apps/web/public/web` mirrors: root-relative `/web/…` via {@link normalizeTokenLogoUrl}.
 */
export function toSameOriginWebMirrorPath(url: string): string | null {
  const normalized = normalizeTokenLogoUrl(unwrapImageProxyUrl(url))
  if (normalized?.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
    return normalized
  }
  return null
}

export function normalizeOfficialTokenDisplayName(
  symbol: string | null | undefined,
  name: string | null | undefined,
): string | undefined {
  const sym = trimmedNonEmptyOrUndefined(symbol)?.toUpperCase()
  if (sym && OFFICIAL_DISPLAY_NAME_BY_SYMBOL[sym]) {
    return OFFICIAL_DISPLAY_NAME_BY_SYMBOL[sym]
  }
  const n = trimmedNonEmptyOrUndefined(name)
  if (n === 'USD//C') {
    return 'USD Coin'
  }
  return n
}

/**
 * When not preferring local `/web/` mirrors, drop trustwallet chain_logo entries
 * so Coingecko / Uniswap assets win (matches frontend logo preference).
 */
export function shouldUseLogoUriFromJson(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') {
    return false
  }
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return false
  }
  if (!isLocalTokenLogosPreferred() && isTrustWalletAssetsLogoUrl(url)) {
    return false
  }
  return true
}

/**
 * GraphQL Image.url: return upstream CDN URL (same as official gateway / app.uniswap.org).
 * `REACT_APP_USE_LOCAL_TOKEN_LOGOS` is applied on the frontend via `/web/` mirrors in
 * buildPreferredTokenLogoSources — not by wrapping CDN URLs in dev image-proxy here.
 */
export function shouldReturnUpstreamLogoUrlDirect(originalUrl: string): boolean {
  const upstream = unwrapImageProxyUrl(originalUrl)
  return isOfficialCdnLogoUrl(upstream)
}

/**
 * Final `Image.url` for browsers: `/web/…` same-origin, official CDN direct, else root-relative image-proxy.
 * Never emit absolute `http://127.0.0.1:…/api/image-proxy` (localhost vs 127.0.0.1 + HTTPS upgrade → ERR_SSL_PROTOCOL_ERROR).
 */
export function resolveClientImageUrl(url: string): string {
  const trimmed = trimmedNonEmptyOrUndefined(url) ?? ''
  if (!trimmed) {
    return ''
  }
  if (trimmed.startsWith('data:')) {
    return trimmed
  }
  if (trimmed.includes('/api/image-proxy')) {
    return resolveClientImageUrl(unwrapImageProxyUrl(trimmed))
  }
  if (shouldReturnUpstreamLogoUrlDirect(trimmed)) {
    return unwrapImageProxyUrl(trimmed)
  }
  const web = normalizeTokenLogoUrl(trimmed)
  if (web?.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
    return web
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`
  }
  if (trimmed.startsWith('/')) {
    return trimmed
  }
  return trimmed
}
