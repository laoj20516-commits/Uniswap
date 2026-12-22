/**
 * Literal RegExp patterns for scraping dev-console / proxy logs and matching
 * `public/web` mirror relative paths. Shared by apps/web download scripts and tests.
 *
 * @see `webMirrorPath.ts` — path normalization (`resolveWebMirrorFilesystemRelativePath`)
 * @see `apps/web/scripts/utils/publicWebMirrorDownload.mjs` — log → download jobs
 */

/** Logo image extensions in mirror / log URLs (literal fragment for docs only). */
export const WEB_MIRROR_LOGO_IMAGE_EXT = '(?:png|jpe?g|webp|svg)' as const

/**
 * `/web/raw.githubusercontent.com/…` in log text.
 * Capture group 1: mirror rel under `public/web` (no `/web/` prefix).
 */
export const WEB_MIRROR_RAW_GITHUB_IN_TEXT_RE =
  /\/web\/(raw\.githubusercontent\.com\/[\w./%+~-]+\.(?:png|jpe?g|webp|svg))/gi

/**
 * `/web/token-icons.s3.amazonaws.com/…` in log text.
 * Capture group 1: mirror rel under `public/web`.
 */
export const WEB_MIRROR_TOKEN_ICONS_S3_IN_TEXT_RE =
  /\/web\/(token-icons\.s3\.amazonaws\.com\/[\w./%+~-]+\.(?:png|jpe?g|webp|svg))/gi

/**
 * `/web/token-logos/{chainId}_{0x40}.png` in log text (legacy local mirror layout).
 * Capture group 1: mirror rel under `public/web`.
 */
export const WEB_MIRROR_TOKEN_LOGOS_IN_TEXT_RE =
  /\/web\/(token-logos\/\d+_0x[a-fA-F0-9]{40}\.png)/gi

/** `https://raw.githubusercontent.com/…` logo URL in log text (full match, no capture). */
export const HTTPS_RAW_GITHUB_LOGO_IN_TEXT_RE =
  /https:\/\/raw\.githubusercontent\.com\/[\w./%+~-]+\.(?:png|jpe?g|webp|svg)/gi

/** `https://token-icons.s3.amazonaws.com/…` logo URL in log text. */
export const HTTPS_TOKEN_ICONS_S3_LOGO_IN_TEXT_RE =
  /https:\/\/token-icons\.s3\.amazonaws\.com\/[\w./%+~-]+\.(?:png|jpe?g|webp|svg)/gi

/**
 * Mirror filesystem rel: Uniswap/assets `…/blockchains/{network}/assets/{0x}/logo.png`.
 * Capture groups: 1 = network slug, 2 = address.
 */
export const UNISWAP_ASSETS_LOGO_MIRROR_REL_RE =
  /^raw\.githubusercontent\.com\/Uniswap\/assets\/master\/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]{40})\/logo\.png$/i

/** Ethereum mainnet-only variant (used when copying to legacy `token-logos/{chainId}_{addr}.png`). */
export const UNISWAP_ASSETS_ETHEREUM_LOGO_MIRROR_REL_RE =
  /^raw\.githubusercontent\.com\/Uniswap\/assets\/master\/blockchains\/ethereum\/assets\/(0x[a-fA-F0-9]{40})\/logo\.png$/i

/** Mirror filesystem rel: S3 EVM address key `token-icons.s3.amazonaws.com/{0x}.png`. */
export const TOKEN_ICONS_S3_EVM_MIRROR_REL_RE =
  /^token-icons\.s3\.amazonaws\.com\/(0x[a-fA-F0-9]{40})\.png$/i

/**
 * Mirror filesystem rel: legacy `token-logos/{chainId}_{0x40}.png`.
 * Capture groups: 1 = chainId, 2 = address.
 */
export const TOKEN_LOGOS_MIRROR_REL_RE = /^token-logos\/(\d+)_(0x[a-fA-F0-9]{40})\.png$/i

/** All log-scrape patterns that capture a `public/web` relative path in group 1. */
export const WEB_MIRROR_LOG_CAPTURE_RE_LIST = [
  WEB_MIRROR_RAW_GITHUB_IN_TEXT_RE,
  WEB_MIRROR_TOKEN_ICONS_S3_IN_TEXT_RE,
  WEB_MIRROR_TOKEN_LOGOS_IN_TEXT_RE,
] as const

/** HTTPS logo URLs in logs (map with `resolveWebMirrorFilesystemRelativePath`). */
export const HTTPS_LOGO_URL_IN_TEXT_RE_LIST = [
  HTTPS_RAW_GITHUB_LOGO_IN_TEXT_RE,
  HTTPS_TOKEN_ICONS_S3_LOGO_IN_TEXT_RE,
] as const
