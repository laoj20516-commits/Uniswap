/**
 * Dev / production **static mirror** layout under `apps/web/public/web` (mounted as `/web/*`).
 *
 * On disk: `public/web/{host}/{pathname…}` matches remote `https://{host}/{pathname…}`.
 * Root-relative **`/web/{host}/…`** (and HTTPS URLs whose **pathname** starts with `/web/`)
 * map to the same `{host}/…` relative path so image-proxy and scripts agree with Express
 * `app.use('/web', express.static(…/public/web))`.
 *
 * @see `tokenLogoUrl.ts` — `/web/token-icons.s3.amazonaws.com/` (S3 keys) and legacy `/web/token-logos/`.
 */

/** Where `public/web` is exposed on the HTTP site (leading slash, trailing slash). */
export const PUBLIC_WEB_ROOT_PATH_PREFIX = '/web/' as const

/**
 * Rejects empty relative paths and `..` substrings for `public/web` bypass probes (align with
 * `apps/web/src/setupProxy.js` — segment `..` and in-segment `..` both unsafe for `path.join`).
 */
export function isUnsafePublicWebMirrorRelativePath(rel: string): boolean {
  return !rel || rel.includes('..')
}

/** Windows-invalid filename characters (same contract as backend `urlPathUtils`). */
const INVALID_FILENAME_CHARS = /[*?<>|:"\\]/g

function sanitizePathSegment(segment: string): string {
  return segment.replace(INVALID_FILENAME_CHARS, '_')
}

function hasParentDirTraversal(relativePath: string): boolean {
  return relativePath.split('/').some((s) => s === '..')
}

/**
 * After stripping the `/web/` mount prefix, sanitize segments and reject `..`.
 */
function relativePathUnderWebMount(pathAfterWeb: string): string | null {
  const normalized = pathAfterWeb.replace(/^\/+/, '')
  if (!normalized) {
    return null
  }
  if (hasParentDirTraversal(normalized)) {
    return null
  }
  const sanitized = normalized.split('/').map(sanitizePathSegment).join('/')
  return sanitized || null
}

/**
 * Returns the **relative path under** `public/web` (or `backend/src/web`): `{host}/…/file`
 * so callers can `path.join(baseDir, …segments)`.
 *
 * Supports:
 * - Root-relative mirror: `/web/assets.coingecko.com/coins/images/1/large/x.png`
 * - HTTPS (any host) with pathname under `/web/`: `https://app.example/web/assets.coingecko.com/…`
 * - Plain remote logo URL: `https://assets.coingecko.com/coins/…/x.png` → `assets.coingecko.com/coins/…/x.png`
 * - `ipfs://` (normalized to `https://ipfs.io/ipfs/…` for host+path layout)
 * - Protocol-relative `//host/path` as HTTPS
 */
export function resolveWebMirrorFilesystemRelativePath(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) {
    return null
  }

  if (trimmed.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
    return relativePathUnderWebMount(trimmed.slice(PUBLIC_WEB_ROOT_PATH_PREFIX.length))
  }

  let normalized = trimmed
  if (normalized.startsWith('ipfs://')) {
    const hash = normalized.replace(/^ipfs:\/\/?(?:ipfs\/)?/, '')
    normalized = `https://ipfs.io/ipfs/${hash}`
  }
  if (normalized.startsWith('//')) {
    normalized = `https:${normalized}`
  }

  if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
    return null
  }

  try {
    const u = new URL(normalized)
    if (u.pathname.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
      return relativePathUnderWebMount(u.pathname.slice(PUBLIC_WEB_ROOT_PATH_PREFIX.length))
    }
    const pathPart = u.pathname.startsWith('/') ? u.pathname.slice(1) : u.pathname
    const sanitized = pathPart.split('/').map(sanitizePathSegment).join('/')
    const host = sanitizePathSegment(u.host)
    if (!host) {
      return null
    }
    if (hasParentDirTraversal(sanitized)) {
      return null
    }
    return sanitized ? `${host}/${sanitized}` : host
  } catch {
    return null
  }
}

/**
 * Maps `https://assets.coingecko.com/…` to the static mirror **`/web/assets.coingecko.com/…`**
 * (files under `apps/web/public/web/assets.coingecko.com/`). Query/hash stripped to match on-disk names;
 * {@link uriToHttpUrls} prepends this so `<img>` tries local mirror before CDN.
 */
function httpsToWebMirrorPathIfHostPrefix(
  input: string,
  hostPathPrefixLower: string,
): string | undefined {
  const rel = resolveWebMirrorFilesystemRelativePath(input)
  if (!rel) {
    return undefined
  }
  if (!rel.toLowerCase().startsWith(hostPathPrefixLower)) {
    return undefined
  }
  return `${PUBLIC_WEB_ROOT_PATH_PREFIX}${rel}`
}

export function assetsCoingeckoHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'assets.coingecko.com/')
}

/**
 * Maps `https://coin-images.coingecko.com/…` to **`/web/coin-images.coingecko.com/…`**
 * (under `apps/web/public/web/coin-images.coingecko.com/`).
 */
export function coinImagesCoingeckoHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'coin-images.coingecko.com/')
}

/**
 * Maps `https://i.seadn.io/…` to **`/web/i.seadn.io/…`** so `<img>` hits the local static mirror
 * before the OpenSea CDN (avoids `ERR_CONNECTION_CLOSED` when the CDN is unreachable).
 */
export function iSeadnHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'i.seadn.io/')
}

/**
 * Maps `https://token-icons.s3.amazonaws.com/…` to **`/web/token-icons.s3.amazonaws.com/…`**
 * (under `apps/web/public/web/token-icons.s3.amazonaws.com/`). Many keys are not public on S3;
 * ship matching filenames locally so `uriToHttpUrls` tries the mirror before HTTPS.
 */
export function tokenIconsS3HttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'token-icons.s3.amazonaws.com/')
}

/**
 * Maps `https://raw.githubusercontent.com/…` to **`/web/raw.githubusercontent.com/…`**
 * (under `apps/web/public/web/raw.githubusercontent.com/`). Used for Uniswap/TrustWallet `assets`
 * logos when the API returns canonical HTTPS; `uriToHttpUrls` prepends this so `<img>` tries the
 * static mirror before GitHub (avoids timeouts / TLS issues where GitHub raw is blocked).
 */
export function rawGithubHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'raw.githubusercontent.com/')
}

/**
 * Maps `https://c.neevacdn.net/…` to **`/web/c.neevacdn.net/…`** (NFT / media CDN used in API fixtures).
 */
export function neevaCdnHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'c.neevacdn.net/')
}

/**
 * Maps `https://openseauserdata.com/…` to **`/web/openseauserdata.com/…`**.
 */
export function openseaUserdataHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'openseauserdata.com/')
}

/**
 * Maps `https://images-currency.meld.io/…` to **`/web/images-currency.meld.io/…`** (fiat on-ramp symbols).
 */
export function meldImagesCurrencyHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'images-currency.meld.io/')
}

/**
 * Maps `https://images-country.meld.io/…` to **`/web/images-country.meld.io/…`** (fiat on-ramp country flags, SVG/PNG).
 */
export function meldImagesCountryHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, 'images-country.meld.io/')
}

/**
 * Maps `https://464911102-files.gitbook.io/…` (ENS docs icons, etc.) to
 * **`/web/464911102-files.gitbook.io/…`** under `apps/web/public/web/464911102-files.gitbook.io/`.
 */
export function gitbookFilesHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, '464911102-files.gitbook.io/')
}

/** Official Uniswap interface assets CDN (cross-network ETH mark, etc.). */
export const UNISWAP_OFFICIAL_CLOUDFRONT_HOST = 'didcmo2jyrnku.cloudfront.net' as const

/**
 * Maps `https://didcmo2jyrnku.cloudfront.net/…` to **`/web/didcmo2jyrnku.cloudfront.net/…`**
 * (under `apps/web/public/web/didcmo2jyrnku.cloudfront.net/`). Ship `assets/eth.png` locally when the CDN is blocked.
 */
export function uniswapOfficialCloudfrontHttpsToWebMirrorPath(input: string): string | undefined {
  return httpsToWebMirrorPathIfHostPrefix(input, `${UNISWAP_OFFICIAL_CLOUDFRONT_HOST}/`)
}

/**
 * Map a remote logo/asset HTTPS URL to its `/web/{host}/…` static mirror when one exists in-repo.
 * Used by web `<img>` and token logo resolution so local `apps/web/public/web` is tried before blocked CDNs.
 */
export function httpsToLocalWebMirrorPath(input: string): string | undefined {
  return (
    tokenIconsS3HttpsToWebMirrorPath(input) ??
    rawGithubHttpsToWebMirrorPath(input) ??
    assetsCoingeckoHttpsToWebMirrorPath(input) ??
    coinImagesCoingeckoHttpsToWebMirrorPath(input) ??
    iSeadnHttpsToWebMirrorPath(input) ??
    uniswapOfficialCloudfrontHttpsToWebMirrorPath(input) ??
    neevaCdnHttpsToWebMirrorPath(input) ??
    openseaUserdataHttpsToWebMirrorPath(input) ??
    meldImagesCurrencyHttpsToWebMirrorPath(input) ??
    meldImagesCountryHttpsToWebMirrorPath(input) ??
    gitbookFilesHttpsToWebMirrorPath(input)
  )
}
