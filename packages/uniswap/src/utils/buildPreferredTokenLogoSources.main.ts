import type { Currency } from '@uniswap/sdk-core'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId, type UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  appendTokenIconsS3MirrorFallbacks,
  appendTokenIconsS3MirrorFallbacksForNative,
  buildNativeUniswapAssetsHttps,
  buildTokenIconsS3AddressLogoUrl,
  buildUniswapAssetsMasterLogoUrl,
  buildUniswapEthereumMainnetAssetsLogoUrl,
  dedupeOrdered,
  evmAddressForUniswapAssetsRepoPath,
  isEvmNativeLogoAddress,
  isHttpOrHttpsUrl,
  isTokenIconsS3HttpsUrl,
  parseUniswapAssetsLogoUrlForPublicWeb,
  parseWebTokenLogosConventionPath,
  preferLocalWebMirrorForLogoUrl,
  sameAddressEthereumBridgedHttpsOnly,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources.shared'
import { isAddress } from 'utilities/src/addresses'
import {
  WEB_RAW_GITHUB_MIRROR_PREFIX,
  webRawGithubMirrorPathToDirectHttps,
} from 'utilities/src/format/urls'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'
import {
  LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR,
  PUBLIC_WEB_TOKEN_ICONS_S3_DIR,
  isGenericTokenLogoPlaceholder,
  normalizeTokenLogoUrl,
} from 'utilities/src/tokens/tokenLogoUrl'

/** Kept for API compatibility; logo resolution no longer reorders local `/web/` vs remote. */
export type TokenLogoRemoteHttpsVsLocal = 'apiHttpsFirst' | 'localTokenLogosFirst'

export type BuildPreferredTokenLogoSourcesOptions = {
  preferPublicWeb?: boolean
  remoteHttpsVsLocal?: TokenLogoRemoteHttpsVsLocal
}

type LogoSources = { uri: string | undefined; fallbackSrcs: string[] }

function promoteLocalMirrorPrimary(
  sources: LogoSources,
  chainId: UniverseChainId,
  addressLower: string,
): LogoSources {
  const githubHttps = buildUniswapAssetsMasterLogoUrl(chainId, addressLower)
  const uri = sources.uri
  // Sparse mirror: if the API already returned a `/web/token-logos|token-icons…` path, prefer
  // Uniswap assets HTTPS first so missing on-disk files are not the primary request.
  if (githubHttps && uri && isPublicWebTokenLogoMirrorPath(uri)) {
    return reorderLocalMirrorToHttpsFallbacks(githubHttps, uri, chainId, addressLower)
  }
  return sources
}

function buildNativeGenericPlaceholderSources(
  currency: Currency,
  remote: string,
  nativeHttps: string | undefined,
): LogoSources {
  const extras: string[] = []
  appendTokenIconsS3MirrorFallbacksForNative(extras, currency.chainId)
  const wrapped = isAddress(getChainInfo(currency.chainId).wrappedNativeCurrency?.address)
  if (wrapped) {
    const networkName = getChainInfo(currency.chainId).assetRepoNetworkName ?? 'ethereum'
    extras.push(
      `${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/${networkName}/assets/${evmAddressForUniswapAssetsRepoPath(
        wrapped.toLowerCase(),
      )}/logo.png`,
    )
  }
  extras.push(remote)
  const primaryNative =
    preferLocalWebMirrorForLogoUrl(nativeHttps ?? remote) ?? nativeHttps ?? remote
  return {
    uri: primaryNative ?? undefined,
    fallbackSrcs: dedupeOrdered(extras),
  }
}

function isPublicWebTokenLogoMirrorPath(url: string): boolean {
  return (
    url.startsWith(`${LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/`) ||
    url.startsWith(`${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/`)
  )
}

function stripInvalidNativeMirrorRemote(normalizedRemote: string | undefined): string | undefined {
  if (!normalizedRemote) {
    return undefined
  }
  const parsed = parseWebTokenLogosConventionPath(normalizedRemote)
  if (
    parsed &&
    isEvmNativeLogoAddress(parsed.addressLower) &&
    isPublicWebTokenLogoMirrorPath(normalizedRemote)
  ) {
    return undefined
  }
  return normalizedRemote
}

function resolveNativeHttpsRemoteSources(
  remote: string,
  nativeHttps: string | undefined,
  chainId: UniverseChainId,
): LogoSources {
  const fallbacks: string[] = []
  const primaryRemote = preferLocalWebMirrorForLogoUrl(remote) ?? remote
  if (nativeHttps && nativeHttps !== remote) {
    fallbacks.push(nativeHttps)
  }
  if (primaryRemote !== remote) {
    fallbacks.push(remote)
  }
  appendTokenIconsS3MirrorFallbacksForNative(fallbacks, chainId)
  return { uri: primaryRemote, fallbackSrcs: dedupeOrdered(fallbacks) }
}

function resolveNativePathRemoteSources(
  remote: string,
  nativeHttps: string | undefined,
  chainId: UniverseChainId,
): LogoSources {
  const fallbacks: string[] = []
  if (nativeHttps) {
    fallbacks.push(nativeHttps)
  }
  appendTokenIconsS3MirrorFallbacksForNative(fallbacks, chainId)
  return { uri: remote, fallbackSrcs: dedupeOrdered(fallbacks) }
}

function resolveNativeCurrencySourcesWithoutRemote(
  nativeHttps: string | undefined,
  chainId: UniverseChainId,
): LogoSources {
  const fallbacks: string[] = []
  appendTokenIconsS3MirrorFallbacksForNative(fallbacks, chainId)
  const primaryNative = preferLocalWebMirrorForLogoUrl(nativeHttps ?? undefined)
  return {
    uri: primaryNative ?? undefined,
    fallbackSrcs: dedupeOrdered([
      ...(nativeHttps && primaryNative !== nativeHttps ? [nativeHttps] : []),
      ...fallbacks,
    ]),
  }
}

function resolveNativeCurrencySources(
  currency: Currency,
  normalizedRemote: string | undefined,
  placeholderRemote?: string,
): LogoSources {
  if (!isUniverseChainId(currency.chainId)) {
    return { uri: normalizedRemote, fallbackSrcs: [] }
  }
  const remote = stripInvalidNativeMirrorRemote(normalizedRemote ?? placeholderRemote)
  const nativeHttps = buildNativeUniswapAssetsHttps(currency.chainId) ?? undefined
  // 后端常把未知 logo 写成 `/web/token-logos/logo.png`；原生分支原先把它当主 URI 且 fallback 为空 → 404。
  // 与 ERC20 占位逻辑对齐：主图用链上原生/Wrapped assets，再试本地 token-icons 镜像与 raw 镜像。
  if (remote && isGenericTokenLogoPlaceholder(remote)) {
    return buildNativeGenericPlaceholderSources(currency, remote, nativeHttps)
  }
  if (remote && isHttpOrHttpsUrl(remote)) {
    return resolveNativeHttpsRemoteSources(remote, nativeHttps, currency.chainId)
  }
  if (remote) {
    return resolveNativePathRemoteSources(remote, nativeHttps, currency.chainId)
  }
  return resolveNativeCurrencySourcesWithoutRemote(nativeHttps, currency.chainId)
}

/**
 * Adds Uniswap assets HTTPS + Ethereum-bridged siblings when `normalizedRemote` matches a local mirror path
 * (legacy `/web/token-logos/{chain}_{addr}` or S3-key `/web/token-icons.s3.amazonaws.com/{addr}`).
 */
function pushFromWebTokenLogoMirrorPath(
  extras: string[],
  normalizedRemote: string,
  chainIdHint?: number,
): void {
  const parsed = parseWebTokenLogosConventionPath(normalizedRemote)
  if (!parsed) {
    return
  }
  const cid =
    parsed.chainId ??
    (chainIdHint !== undefined && isUniverseChainId(chainIdHint) ? chainIdHint : undefined)
  if (cid !== undefined) {
    const ghFromPath = buildUniswapAssetsMasterLogoUrl(cid, parsed.addressLower)
    if (ghFromPath && ghFromPath !== normalizedRemote) {
      extras.push(ghFromPath)
    }
    extras.push(...sameAddressEthereumBridgedHttpsOnly(cid, parsed.addressLower))
    return
  }
  const ethMain = buildUniswapEthereumMainnetAssetsLogoUrl(parsed.addressLower)
  if (ethMain && ethMain !== normalizedRemote) {
    extras.push(ethMain)
  }
}

function collectTokenExtrasFromHttpsRemote(
  normalizedRemote: string,
  githubHttps: string | null,
  chainIdHint?: number,
): string[] {
  const extras: string[] = []
  const parsed = parseUniswapAssetsLogoUrlForPublicWeb(normalizedRemote)
  if (parsed && isUniverseChainId(parsed.chainId)) {
    appendTokenIconsS3MirrorFallbacks(extras, parsed.chainId, parsed.addressLower)
    if (isLocalTokenLogosPreferred()) {
      const networkName = getChainInfo(parsed.chainId).assetRepoNetworkName ?? 'ethereum'
      extras.push(
        `${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/${networkName}/assets/${evmAddressForUniswapAssetsRepoPath(
          parsed.addressLower,
        )}/logo.png`,
      )
    }
    extras.push(...sameAddressEthereumBridgedHttpsOnly(parsed.chainId, parsed.addressLower))
  }
  pushFromWebTokenLogoMirrorPath(extras, normalizedRemote, chainIdHint)
  if (githubHttps && githubHttps !== normalizedRemote) {
    extras.push(githubHttps)
  }
  return extras
}

function collectTokenExtrasFromNonHttpsRemote(
  normalizedRemote: string,
  chainIdHint?: number,
): string[] {
  const extras: string[] = []
  pushFromWebTokenLogoMirrorPath(extras, normalizedRemote, chainIdHint)
  return extras
}

/**
 * When the local mirror is sparse, use Uniswap assets HTTPS before `/web/token-logos/…` paths
 * from the API so the browser does not hit 404/403/504 on missing proxy files first.
 */
function reorderLocalMirrorToHttpsFallbacks(
  githubHttps: string,
  normalizedRemote: string,
  chainId: UniverseChainId,
  addressLower: string,
): LogoSources {
  const fallbacks: string[] = [...sameAddressEthereumBridgedHttpsOnly(chainId, addressLower)]
  // Keep the API-supplied `/web/…` path as a fallback only — do not invent sibling mirror URLs.
  fallbacks.push(normalizedRemote)
  return {
    uri: githubHttps,
    fallbackSrcs: dedupeOrdered(fallbacks),
  }
}

function resolveTokenLogoSourcesFromHttpsRemote(
  normalizedRemote: string,
  addressLower: string,
  githubHttps: string | null,
  chainId: Currency['chainId'],
): LogoSources {
  const extras = collectTokenExtrasFromHttpsRemote(normalizedRemote, githubHttps, chainId)
  const primary = preferLocalWebMirrorForLogoUrl(normalizedRemote) ?? normalizedRemote
  const fallbacks =
    primary !== normalizedRemote
      ? dedupeOrdered([normalizedRemote, ...extras])
      : dedupeOrdered(extras)
  return {
    uri: primary,
    fallbackSrcs: fallbacks,
  }
}

function resolveTokenLogoSourcesWithRemotePath(
  currency: Currency & { isToken: true },
  normalizedRemote: string,
  addressLower: string,
  githubHttps: string | null,
): LogoSources {
  if (
    isGenericTokenLogoPlaceholder(normalizedRemote) &&
    githubHttps &&
    isUniverseChainId(currency.chainId)
  ) {
    const fallbacks: string[] = [
      ...sameAddressEthereumBridgedHttpsOnly(currency.chainId, addressLower),
      normalizedRemote,
    ]
    return { uri: githubHttps, fallbackSrcs: dedupeOrdered(fallbacks) }
  }
  const rawGithubDirect = webRawGithubMirrorPathToDirectHttps(normalizedRemote)
  if (!isLocalTokenLogosPreferred() && rawGithubDirect) {
    const fallbacks: string[] = []
    if (githubHttps && githubHttps !== rawGithubDirect) {
      fallbacks.push(githubHttps)
    }
    if (isUniverseChainId(currency.chainId)) {
      fallbacks.push(...sameAddressEthereumBridgedHttpsOnly(currency.chainId, addressLower))
    }
    appendTokenIconsS3MirrorFallbacks(fallbacks, currency.chainId, addressLower)
    return { uri: rawGithubDirect, fallbackSrcs: dedupeOrdered(fallbacks) }
  }
  if (
    !isLocalTokenLogosPreferred() &&
    isPublicWebTokenLogoMirrorPath(normalizedRemote) &&
    isUniverseChainId(currency.chainId)
  ) {
    if (githubHttps) {
      return reorderLocalMirrorToHttpsFallbacks(
        githubHttps,
        normalizedRemote,
        currency.chainId,
        addressLower,
      )
    }
    const ethMain = buildUniswapEthereumMainnetAssetsLogoUrl(addressLower)
    if (ethMain) {
      return {
        uri: ethMain,
        fallbackSrcs: dedupeOrdered([
          ...collectTokenExtrasFromNonHttpsRemote(normalizedRemote, currency.chainId),
          normalizedRemote,
        ]),
      }
    }
  }
  const fallbacks = collectTokenExtrasFromNonHttpsRemote(normalizedRemote, currency.chainId)
  appendTokenIconsS3MirrorFallbacks(fallbacks, currency.chainId, addressLower)
  return {
    uri: normalizedRemote,
    fallbackSrcs: dedupeOrdered(fallbacks),
  }
}

function resolveTokenLogoSourcesWithoutRemote(
  currency: Currency & { isToken: true },
  addressLower: string,
  githubHttps: string | null,
  tokenIconsAddress: string,
): LogoSources {
  if (!githubHttps) {
    const fallbacks: string[] = []
    appendTokenIconsS3MirrorFallbacks(fallbacks, currency.chainId, addressLower)
    return {
      uri: isLocalTokenLogosPreferred() ? tokenIconsAddress : undefined,
      fallbackSrcs: dedupeOrdered(fallbacks),
    }
  }
  if (!isUniverseChainId(currency.chainId)) {
    const fallbacks: string[] = []
    appendTokenIconsS3MirrorFallbacks(fallbacks, currency.chainId, addressLower)
    return {
      uri: githubHttps,
      fallbackSrcs: dedupeOrdered(fallbacks),
    }
  }
  const defaultFallbacks: string[] = [
    ...sameAddressEthereumBridgedHttpsOnly(currency.chainId, addressLower),
  ]
  // Do not invent `/web/token-logos|token-icons…` or raw-github mirror paths here — sparse
  // `public/web` would 404; primary is already Uniswap assets HTTPS.
  return {
    uri: githubHttps,
    fallbackSrcs: dedupeOrdered(defaultFallbacks),
  }
}

/**
 * Token logo URIs for {@link CurrencyLogo}: use **normalized API/backend URLs as-is** (plus optional
 * browser requests what the data layer provides.
 */
export function buildPreferredTokenLogoSources(
  currency: Currency,
  remoteLogoUrl: string | null | undefined,
  _options?: BuildPreferredTokenLogoSourcesOptions,
): LogoSources {
  const rawRemote = trimmedNonEmptyOrUndefined(remoteLogoUrl)
  const placeholderRemote =
    rawRemote != null && isGenericTokenLogoPlaceholder(rawRemote) ? rawRemote : undefined
  const normalizedRemote = normalizeTokenLogoUrl(remoteLogoUrl)

  if (!currency.isToken) {
    return resolveNativeCurrencySources(currency, normalizedRemote, placeholderRemote)
  }

  const checksummed = isAddress(currency.address)
  if (!checksummed) {
    return { uri: normalizedRemote, fallbackSrcs: [] }
  }

  const addressLower = checksummed.toLowerCase()
  // Native sentinels (`0x0000…`, `0xeeee…`) — use chain native logos, not `token-icons…/{address}.png`.
  if (isUniverseChainId(currency.chainId) && isEvmNativeLogoAddress(addressLower)) {
    return resolveNativeCurrencySources(currency, normalizedRemote, placeholderRemote)
  }

  const githubHttps = buildUniswapAssetsMasterLogoUrl(currency.chainId, addressLower)
  let result: LogoSources
  if (normalizedRemote && isHttpOrHttpsUrl(normalizedRemote)) {
    if (!isLocalTokenLogosPreferred() && isTokenIconsS3HttpsUrl(normalizedRemote) && githubHttps) {
      result = {
        uri: githubHttps,
        fallbackSrcs: dedupeOrdered([
          normalizedRemote,
          ...collectTokenExtrasFromHttpsRemote(normalizedRemote, githubHttps, currency.chainId),
        ]),
      }
    } else {
      result = resolveTokenLogoSourcesFromHttpsRemote(
        normalizedRemote,
        addressLower,
        githubHttps,
        currency.chainId,
      )
    }
  } else if (normalizedRemote) {
    result = resolveTokenLogoSourcesWithRemotePath(
      currency,
      normalizedRemote,
      addressLower,
      githubHttps,
    )
  } else if (placeholderRemote && githubHttps) {
    result = resolveTokenLogoSourcesWithRemotePath(
      currency,
      placeholderRemote,
      addressLower,
      githubHttps,
    )
  } else {
    result = resolveTokenLogoSourcesWithoutRemote(
      currency,
      addressLower,
      githubHttps,
      buildTokenIconsS3AddressLogoUrl(addressLower),
    )
  }

  if (isUniverseChainId(currency.chainId)) {
    return promoteLocalMirrorPrimary(result, currency.chainId, addressLower)
  }
  return result
}
