import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import {
  ALL_CHAIN_IDS,
  isUniverseChainId,
  UniverseChainId,
  type UniverseChainInfo,
} from 'uniswap/src/features/chains/types'
import { isAddress } from 'utilities/src/addresses'
import { webRawGithubMirrorUrlToDirectHttps } from 'utilities/src/format/urls'
import {
  PUBLIC_WEB_ROOT_PATH_PREFIX,
  tokenIconsS3HttpsToWebMirrorPath,
} from 'utilities/src/format/webMirrorPath'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'
import {
  DEFAULT_NATIVE_CURRENCY_ADDRESS,
  ZERO_ADDRESS_NATIVE_SENTINEL,
} from 'utilities/src/tokens/constants'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'
import { resolveTokenLogoLookupAddress } from 'utilities/src/tokens/logoLookupAddress'
import {
  PUBLIC_WEB_TOKEN_ICONS_S3_DIR,
  PUBLIC_WEB_TOKEN_LOGO_DIR,
  WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE,
  WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE,
} from 'utilities/src/tokens/tokenLogoUrl'

/** Native gas-currency display addresses — must not use ERC-20 S3 keys like `0xeeee….png`. */
export function isEvmNativeLogoAddress(addressLower: string): boolean {
  const lower = addressLower.toLowerCase()
  return (
    lower === ZERO_ADDRESS_NATIVE_SENTINEL ||
    lower === DEFAULT_NATIVE_CURRENCY_ADDRESS.toLowerCase()
  )
}

export {
  PUBLIC_WEB_TOKEN_ICONS_S3_DIR,
  PUBLIC_WEB_TOKEN_LOGO_DIR,
  WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE,
  WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE,
}

type NativeCurrencyLogoSource = UniverseChainInfo['nativeCurrency']['logo']

/**
 * Webpack `require('./x.png')` often resolves to a **string** URL; RN Metro uses a **number** module id.
 * Only string / `{ uri }` shapes are usable as remote `src` / `uri` on image components.
 */
export function nativeCurrencyLogoToHttpOrPathString(
  logo: NativeCurrencyLogoSource | undefined,
): string | undefined {
  if (logo === undefined) {
    return undefined
  }
  if (typeof logo === 'string') {
    return trimmedNonEmptyOrUndefined(logo)
  }
  if (typeof logo === 'number') {
    return undefined
  }
  if (Array.isArray(logo)) {
    const first = logo[0]
    return first !== undefined
      ? nativeCurrencyLogoToHttpOrPathString(first as NativeCurrencyLogoSource)
      : undefined
  }
  if (typeof logo === 'object' && logo !== null && 'uri' in logo) {
    const u = (logo as { uri?: unknown }).uri
    if (typeof u === 'string') {
      return trimmedNonEmptyOrUndefined(u)
    }
  }
  return undefined
}

/**
 * Canonical HTTPS keys under `token-icons.s3.amazonaws.com` (mirror on disk:
 * `apps/web/public/web/token-icons.s3.amazonaws.com/*.png`). `uriToHttpUrls` prepends `/web/…` first.
 * Symbols not listed fall back to wrapped-native Uniswap/assets when applicable.
 */
const TOKEN_ICONS_S3_NATIVE_BY_SYMBOL: Readonly<Record<string, string>> = {
  ETH: 'https://token-icons.s3.amazonaws.com/eth.png',
  BNB: 'https://token-icons.s3.amazonaws.com/bnb.png',
  AVAX: 'https://token-icons.s3.amazonaws.com/avax.png',
  POL: 'https://token-icons.s3.amazonaws.com/pol.png',
  /** Legacy symbol; same on-disk asset as `POL` (`matic.png` copy). */
  MATIC: 'https://token-icons.s3.amazonaws.com/matic.png',
  SOL: 'https://token-icons.s3.amazonaws.com/sol.png',
  CELO: 'https://token-icons.s3.amazonaws.com/celo.png',
  MON: 'https://token-icons.s3.amazonaws.com/mon.png',
}

function tokenIconsHttpsForNativeSymbol(symbol: string | undefined): string | null {
  if (!symbol) {
    return null
  }
  const url = TOKEN_ICONS_S3_NATIVE_BY_SYMBOL[symbol.toUpperCase()]
  return url ?? null
}

/**
 * ERC-20 mark on the public token-icons bucket (`{addressLower}.png`).
 * Often loads when `raw.githubusercontent.com` is blocked; `uriToHttpUrls` prepends `/web/token-icons.s3.amazonaws.com/…` first.
 */
export function buildTokenIconsS3AddressLogoUrl(addressLower: string): string {
  return `https://token-icons.s3.amazonaws.com/${addressLower}.png`
}

/** Public S3 bucket currently returns 403; only use HTTPS + `/web/` mirror keys when local logos are preferred. */
export function isTokenIconsS3HttpsUrl(url: string): boolean {
  try {
    const u = new URL(url.trim())
    return u.hostname === 'token-icons.s3.amazonaws.com'
  } catch {
    return false
  }
}

/**
 * When local `/web/…` mirrors are preferred, use the static mirror for token-icons S3 HTTPS only.
 * The public S3 bucket returns 403; live HTTPS often fails as ERR_CONNECTION_CLOSED when blocked.
 * Other hosts (GitHub raw, CoinGecko) keep HTTPS primary — see `reorderLocalMirrorToHttpsFallbacks`.
 */
export function preferLocalWebMirrorForLogoUrl(url: string | undefined | null): string | undefined {
  const t = trimmedNonEmptyOrUndefined(url)
  if (!t) {
    return undefined
  }
  if (!isLocalTokenLogosPreferred()) {
    return t
  }
  if (t.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
    return t
  }
  if (isTokenIconsS3HttpsUrl(t)) {
    return tokenIconsS3HttpsToWebMirrorPath(t) ?? t
  }
  return t
}

/**
 * Append local `/web/…` mirror candidates for an address.
 *
 * **Sparse-mirror rule:** do **not** invent `/web/token-logos/{chain}_{addr}.*` or S3-key paths
 * the API never returned. Backend `getLogoUrlForToken` / `getLocalLogoPath` only emit those when
 * the file exists; inventing ghosts causes console 404 spam in local production (`yarn web start`).
 * Prefer Uniswap assets HTTPS (and API-supplied `/web/…` URLs) instead.
 */
export function appendLocalTokenLogoMirrorCandidates(
  _target: string[],
  _chainId: number,
  _addressLower: string,
): void {
  // Intentionally no-op — see JSDoc. Call sites keep the hook for API-provided paths.
}

/**
 * @deprecated Sparse local mirrors must not invent `{chain}_{addr}` paths. Always `undefined`;
 * use API/backend URLs that already point at on-disk files under `public/web`.
 */
export function pickLocalTokenLogoPrimaryUri(
  _chainId: UniverseChainId,
  _addressLower: string,
): string | undefined {
  return undefined
}

/** Append local `/web/…` mirror paths when `REACT_APP_USE_LOCAL_TOKEN_LOGOS` / dev default is on (no live S3 HTTPS — bucket 403s). */
export function appendTokenIconsS3MirrorFallbacks(
  target: string[],
  chainId: number,
  addressLower: string,
): void {
  if (!isLocalTokenLogosPreferred() || isEvmNativeLogoAddress(addressLower)) {
    return
  }
  appendLocalTokenLogoMirrorCandidates(target, chainId, addressLower)
}

export function appendTokenIconsS3MirrorFallbacksForNative(
  target: string[],
  chainId: UniverseChainId,
): void {
  if (!isLocalTokenLogosPreferred()) {
    return
  }
  target.push(...localConventionTripleForNative(chainId))
}

/**
 * Uniswap/assets tree uses **EIP-55 checksummed** `0x…` directory names; all-lowercase paths 404 on
 * `raw.githubusercontent.com`. S3 token-icons keys stay lowercase — do not use this for S3 URLs.
 */
export function evmAddressForUniswapAssetsRepoPath(addressLower: string): string {
  const cs = isAddress(addressLower)
  return cs || addressLower
}

export type ParsedWebTokenLogoMirrorPath = {
  addressLower: string
  /** Set only for legacy `/web/token-logos/{chain}_{addr}` paths (chain was part of the filename). */
  chainId?: UniverseChainId
}

/**
 * Parse legacy `/web/token-logos/{chain}_{address}.ext` or S3-mirror `/web/token-icons.s3.amazonaws.com/{0x40}.ext`
 * (same **pathname** on an absolute app URL). S3-style paths omit chain — use {@link buildUniswapAssetsMasterLogoUrl}
 * with an explicit `chainId` when you have it.
 */
export function parseWebTokenLogosConventionPath(
  input: string,
): ParsedWebTokenLogoMirrorPath | null {
  const tryLegacyPath = (path: string): ParsedWebTokenLogoMirrorPath | null => {
    const p = trimmedNonEmptyOrUndefined(path)
    if (!p) {
      return null
    }
    const m = p.match(WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE)
    if (!m) {
      return null
    }
    const n = Number(m[1])
    const addr = m[2]?.toLowerCase()
    if (!Number.isFinite(n) || !addr || !isAddress(addr) || !isUniverseChainId(n)) {
      return null
    }
    return { chainId: n, addressLower: addr }
  }
  const tryS3MirrorPath = (path: string): ParsedWebTokenLogoMirrorPath | null => {
    const p = trimmedNonEmptyOrUndefined(path)
    if (!p) {
      return null
    }
    const m = p.match(WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE)
    if (!m) {
      return null
    }
    const addr = m[1]?.toLowerCase()
    if (!addr || !isAddress(addr)) {
      return null
    }
    return { addressLower: addr }
  }
  const t = trimmedNonEmptyOrUndefined(input)
  if (!t) {
    return null
  }
  const legacyDirect = tryLegacyPath(t)
  if (legacyDirect) {
    return legacyDirect
  }
  const s3Direct = tryS3MirrorPath(t)
  if (s3Direct) {
    return s3Direct
  }
  try {
    const u = new URL(t)
    return tryLegacyPath(u.pathname) ?? tryS3MirrorPath(u.pathname)
  } catch {
    return null
  }
}

/**
 * Same substring as {@link isUniswapAssetsBlockchainsRawHttps} (raw GitHub Uniswap `assets` `master` tree).
 * Mirror paths under `/web/raw.githubusercontent.com/...` contain this segment as well.
 */
export const REMOTE_UNISWAP_ASSETS_BLOCKCHAINS =
  'raw.githubusercontent.com/Uniswap/assets/master/blockchains/' as const

export function isUniswapAssetsBlockchainsRawHttps(url: string): boolean {
  return url.includes(REMOTE_UNISWAP_ASSETS_BLOCKCHAINS)
}

/**
 * After {@link isUniswapAssetsBlockchainsRawHttps} / `includes(REMOTE_UNISWAP_ASSETS_BLOCKCHAINS)`, match logo path tail only.
 */
const UNISWAP_ASSETS_LOGO_PATH_RE =
  /\/blockchains\/([^/]+)\/assets\/(0x[a-fA-F0-9]{40})\/logo\.(?:png|svg|webp|jpg|jpeg)(?:\?|$)/i

export function dedupeOrdered(urls: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const u of urls) {
    if (!u || seen.has(u)) {
      continue
    }
    seen.add(u)
    out.push(u)
  }
  return out
}

/**
 * Local `/web/token-icons.s3.amazonaws.com/{address}.*` candidates (same keys as `https://token-icons.s3.amazonaws.com/`).
 * `chainId` is accepted for API stability; multi-chain disambiguation uses Uniswap assets URLs, not this path.
 */
export function localConventionTriple(
  _chainId: number,
  addressLower: string,
): readonly [string, string, string] {
  const base = `${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/${addressLower}`
  return [`${base}.png`, `${base}.svg`, `${base}.webp`] as const
}

export function isHttpOrHttpsUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://')
}

/** Public Uniswap assets repo logo (works when the local token-icons mirror is sparse). */
export function buildUniswapAssetsMasterLogoUrl(
  chainId: number,
  addressLower: string,
): string | null {
  if (!isUniverseChainId(chainId)) {
    return null
  }
  try {
    const chainInfo = getChainInfo(chainId)
    const networkName = chainInfo.assetRepoNetworkName ?? 'ethereum'
    const pathAddr = evmAddressForUniswapAssetsRepoPath(resolveTokenLogoLookupAddress(addressLower))
    return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${networkName}/assets/${pathAddr}/logo.png`
  } catch {
    return null
  }
}

/**
 * Uniswap/assets 上 **以太坊主网** 目录下的同地址 logo（与仓库路径一致）。
 * 大量 L2 桥接代币与主网同 `0x` 地址，但仓库里只有 `blockchains/ethereum/...`，没有各 L2 子目录文件。
 */
export function buildUniswapEthereumMainnetAssetsLogoUrl(addressLower: string): string {
  const pathAddr = evmAddressForUniswapAssetsRepoPath(resolveTokenLogoLookupAddress(addressLower))
  return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/${pathAddr}/logo.png`
}

/**
 * L2 等与主网同地址的代币：仅追加主网 Uniswap assets **HTTPS**（无 `/web/` 镜像改写）。
 */
export function sameAddressEthereumBridgedHttpsOnly(
  chainId: UniverseChainId,
  addressLower: string,
): string[] {
  const networkName = getChainInfo(chainId).assetRepoNetworkName ?? 'ethereum'
  if (networkName === 'ethereum') {
    return []
  }
  return [buildUniswapEthereumMainnetAssetsLogoUrl(addressLower)]
}

/** 同地址主网 logo 回退：仅 HTTPS（不在前端追加 `/web/...` 镜像路径）。 */
export function sameAddressEthereumBridgedLogoCandidates(
  chainId: UniverseChainId,
  addressLower: string,
): string[] {
  return sameAddressEthereumBridgedHttpsOnly(chainId, addressLower)
}

/**
 * Default HTTPS (or same-origin) logo for **native** gas currency on a chain.
 *
 * Order:
 * 1. `nativeCurrency.logo` when it resolves to a string URL (e.g. webpack `require` → URL).
 * 2. Known **native** marks on the public token-icons CDN (e.g. `eth.png` for symbol `ETH`) when the logo is RN-only `require` (no URL).
 * 3. Uniswap/assets **wrapped-native** path (last resort when the above are unavailable; assets has no `0xeeee…` folder).
 */
export function buildNativeUniswapAssetsHttps(chainId: UniverseChainId): string | null {
  try {
    const info = getChainInfo(chainId)
    const fromConfigured = nativeCurrencyLogoToHttpOrPathString(info.nativeCurrency.logo)
    if (fromConfigured) {
      return fromConfigured
    }
    const fromTokenIcons = tokenIconsHttpsForNativeSymbol(info.nativeCurrency.symbol)
    if (fromTokenIcons) {
      return fromTokenIcons
    }
    const networkName = info.assetRepoNetworkName ?? 'ethereum'
    if (chainId === UniverseChainId.Solana) {
      const mint = info.wrappedNativeCurrency.address
      return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${networkName}/assets/${mint}/logo.png`
    }
    const wrapped = isAddress(info.wrappedNativeCurrency?.address)
    if (!wrapped) {
      return null
    }
    const pathAddr = evmAddressForUniswapAssetsRepoPath(wrapped.toLowerCase())
    return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${networkName}/assets/${pathAddr}/logo.png`
  } catch {
    return null
  }
}

function publicWebPathForNativeTokenIconsSymbol(symbol: string | undefined): string | null {
  const https = tokenIconsHttpsForNativeSymbol(symbol)
  if (!https) {
    return null
  }
  const file = https.split('/').pop()
  if (!file) {
    return null
  }
  return `${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/${file}`
}

/** Local mirror candidates: S3 native symbol file + wrapped-native address keys (EVM) or mint key (Solana). */
export function localConventionTripleForNative(chainId: UniverseChainId): string[] {
  const info = getChainInfo(chainId)
  const out: string[] = []
  const symPath = publicWebPathForNativeTokenIconsSymbol(info.nativeCurrency.symbol)
  if (symPath) {
    out.push(symPath)
  }
  if (chainId === UniverseChainId.Solana) {
    const mint = info.wrappedNativeCurrency.address
    out.push(...localConventionTriple(chainId, mint))
    return dedupeOrdered(out)
  }
  const wrapped = isAddress(info.wrappedNativeCurrency?.address)
  if (!wrapped) {
    return dedupeOrdered(out)
  }
  out.push(...localConventionTriple(chainId, wrapped.toLowerCase()))
  return dedupeOrdered(out)
}

let assetRepoNetworkToChainId: ReadonlyMap<string, UniverseChainId> | undefined

function getAssetRepoNetworkToChainId(): ReadonlyMap<string, UniverseChainId> {
  if (!assetRepoNetworkToChainId) {
    const m = new Map<string, UniverseChainId>()
    for (const id of ALL_CHAIN_IDS) {
      const name = getChainInfo(id).assetRepoNetworkName
      if (name) {
        m.set(name.toLowerCase(), id)
      }
    }
    assetRepoNetworkToChainId = m
  }
  return assetRepoNetworkToChainId
}

/**
 * 从常见远程 logo URL（当前支持 Uniswap assets GitHub 路径）解析链与地址，用于生成 `/web/token-icons.s3.amazonaws.com/{addr}.*`。
 */
export function parseUniswapAssetsLogoUrlForPublicWeb(
  url: string,
): { chainId: UniverseChainId; addressLower: string } | null {
  const trimmed = trimmedNonEmptyOrUndefined(url)
  if (!trimmed) {
    return null
  }
  const candidates = [trimmed]
  try {
    const u = new URL(trimmed)
    // 绝对 URL 且 pathname 为 `/web/raw.githubusercontent.com/...` 时，再试 pathname+search（与 hostname 无关；localhost 上常见）
    if (u.pathname.startsWith('/web/')) {
      candidates.push(u.pathname + u.search)
    }
  } catch {
    // ignore
  }

  for (const s of candidates) {
    if (!isUniswapAssetsBlockchainsRawHttps(s)) {
      continue
    }
    const m = s.match(UNISWAP_ASSETS_LOGO_PATH_RE)
    if (!m) {
      continue
    }
    const network = m[1]?.toLowerCase()
    const addressLower = m[2]?.toLowerCase()
    if (!network || !addressLower) {
      continue
    }
    const chainId = getAssetRepoNetworkToChainId().get(network)
    if (chainId === undefined) {
      return null
    }
    return { chainId, addressLower }
  }
  return null
}

/** `/web/raw.githubusercontent.com/Uniswap/...` → same path on real GitHub (bypasses dev proxy when mirror 504s). */
export function webRawGithubMirrorToDirectHttps(mirrorPath: string): string | undefined {
  return webRawGithubMirrorUrlToDirectHttps(mirrorPath)
}
