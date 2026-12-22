import { PUBLIC_WEB_ROOT_PATH_PREFIX } from 'utilities/src/format/webMirrorPath'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'

/**
 * Canonical **`/web/token-icons.s3.amazonaws.com/`** root: local mirror uses the **same path keys** as
 * `https://token-icons.s3.amazonaws.com/…` (EVM: `{addressLower}.png`, native symbols: `eth.png`, …).
 * Per-chain `{chainId}_{0x40}` files live only under legacy {@link LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}.
 *
 * @see `packages/uniswap/src/utils/buildPreferredTokenLogoSources.shared.ts` for fallbacks when the same
 * `0x` address exists on multiple chains (Uniswap assets per-network + mainnet-bridged HTTPS).
 */

/** Root-relative directory for token-icons S3 key mirror under `public/web/token-icons.s3.amazonaws.com/`. */
export const PUBLIC_WEB_TOKEN_ICONS_S3_DIR = '/web/token-icons.s3.amazonaws.com' as const

/**
 * @deprecated Use {@link PUBLIC_WEB_TOKEN_ICONS_S3_DIR}. Kept as an alias so older docs/tests that still
 * import this name resolve to the S3-mirror root (not `/web/token-logos`).
 */
export const PUBLIC_WEB_TOKEN_LOGO_DIR = PUBLIC_WEB_TOKEN_ICONS_S3_DIR

/** Legacy root for historical `{chainId}_{0x40}.{ext}` files (`public/web/token-logos/`). */
export const LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR = '/web/token-logos' as const

/**
 * **Literal** RegExp: S3-style EVM address key under {@link PUBLIC_WEB_TOKEN_ICONS_S3_DIR} only.
 */
export const WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE =
  /^\/web\/token-icons\.s3\.amazonaws\.com\/(0x[a-fA-F0-9]{40})\.[a-z0-9]+$/i

/**
 * **Literal** RegExp (satisfies `security/detect-non-literal-regexp`): legacy root-relative path
 * `{@link LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/{numericChainId}_{0x+40hex}.{ext}` only.
 */
export const WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE =
  /^\/web\/token-logos\/(\d+)_(0x[a-fA-F0-9]{40})\.[a-z0-9]+$/i

/** Generic backend placeholders — treat as missing so chain-specific assets URLs apply. */
export const GENERIC_TOKEN_LOGO_PLACEHOLDER_PATHS = [
  `${LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/logo.png`,
  `${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/logo.png`,
  'logo.png',
  '/logo.png',
] as const

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase()
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]'
}

function pathnameFromUrlCandidate(url: string): string | undefined {
  try {
    return new URL(url, 'http://placeholder.local').pathname
  } catch {
    return undefined
  }
}

/**
 * True when `pathname` is exactly a known generic placeholder (not `…/assets/0x…/logo.png`).
 */
export function isGenericTokenLogoPlaceholderPathname(pathname: string): boolean {
  return GENERIC_TOKEN_LOGO_PLACEHOLDER_PATHS.some((p) => pathname === p || pathname === `/${p}`)
}

/**
 * True when the raw logo string is a non-empty generic placeholder (API `/web/.../logo.png`, etc.).
 */
export function isGenericTokenLogoPlaceholder(url: string | undefined | null): boolean {
  const t = trimmedNonEmptyOrUndefined(url)
  if (!t) {
    return false
  }
  if (
    GENERIC_TOKEN_LOGO_PLACEHOLDER_PATHS.includes(
      t as (typeof GENERIC_TOKEN_LOGO_PLACEHOLDER_PATHS)[number],
    )
  ) {
    return true
  }
  const pathname = pathnameFromUrlCandidate(t)
  return pathname != null && isGenericTokenLogoPlaceholderPathname(pathname)
}

function coerceLoopbackAbsoluteToWebPath(url: string): string {
  try {
    const u = new URL(url)
    if (!isLoopbackHost(u.hostname)) {
      return url
    }
    const pathAndQuery = `${u.pathname}${u.search}`
    if (!pathAndQuery.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
      return url
    }
    return pathAndQuery
  } catch {
    return url
  }
}

/**
 * True when a trimmed logo string looks like a URL or path (not a bare token symbol like `ETH`).
 * Shared by frontend {@link normalizeTokenLogoUrl} and backend {@link getAbsoluteLogoUrl}.
 */
export function isLikelyTokenLogoUrlString(value: string): boolean {
  const t = value.trim()
  if (!t) {
    return false
  }
  if (
    t.startsWith('http://') ||
    t.startsWith('https://') ||
    t.startsWith('data:') ||
    t.startsWith('ipfs://') ||
    t.startsWith('//')
  ) {
    return true
  }
  if (t.startsWith('/')) {
    return true
  }
  if (t.startsWith('web/')) {
    return true
  }
  if (t.includes('/')) {
    return true
  }
  if (t.includes('.')) {
    return true
  }
  return false
}

/**
 * Single entry for token logo URL normalization (uniswap + apps/web + backend parity):
 *
 * 1. trim / empty → `undefined`
 * 2. bare symbols (e.g. `ETH`) → `undefined` (use native/assets fallbacks)
 * 3. generic placeholder paths → `undefined` (exact match only)
 * 4. loopback `https://127.0.0.1:3000/web/…` → root-relative `/web/…`
 * 5. re-check placeholder after loopback coercion
 *
 * GitHub / CDN HTTPS stay as-is for {@link buildPreferredTokenLogoSources} / web mirror helpers.
 */
export function normalizeTokenLogoUrl(url: string | undefined | null): string | undefined {
  const t = trimmedNonEmptyOrUndefined(url)
  if (!t) {
    return undefined
  }
  if (!isLikelyTokenLogoUrlString(t)) {
    return undefined
  }
  if (isGenericTokenLogoPlaceholder(t)) {
    return undefined
  }
  const coerced = coerceLoopbackAbsoluteToWebPath(t)
  if (isGenericTokenLogoPlaceholder(coerced)) {
    return undefined
  }
  return coerced
}

/**
 * Strip `/api/image-proxy?url=` wrapper (absolute or root-relative). Used by backend GraphQL
 * {@link resolveClientImageUrl} and parity helpers before {@link normalizeTokenLogoUrl}.
 */
export function unwrapImageProxyUrl(url: string | undefined | null): string {
  const t = trimmedNonEmptyOrUndefined(url)
  if (!t || !t.includes('/api/image-proxy')) {
    return t ?? ''
  }
  try {
    const u = new URL(t, t.startsWith('/') ? 'http://localhost' : undefined)
    const inner = u.searchParams.get('url')
    if (inner) {
      return decodeURIComponent(inner)
    }
  } catch {
    /* ignore */
  }
  return t
}
