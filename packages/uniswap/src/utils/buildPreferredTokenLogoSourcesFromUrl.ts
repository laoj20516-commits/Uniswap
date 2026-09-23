import { isUniverseChainId, type UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  buildUniswapAssetsMasterLogoUrl,
  buildUniswapEthereumMainnetAssetsLogoUrl,
  dedupeOrdered,
  parseWebTokenLogosConventionPath,
  sameAddressEthereumBridgedHttpsOnly,
  type ParsedWebTokenLogoMirrorPath,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources.shared'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'
import {
  LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR,
  PUBLIC_WEB_TOKEN_ICONS_S3_DIR,
  normalizeTokenLogoUrl,
} from 'utilities/src/tokens/tokenLogoUrl'

function isPublicWebTokenLogoMirrorPath(url: string): boolean {
  return (
    url.startsWith(`${LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/`) ||
    url.startsWith(`${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/`)
  )
}

function resolveLogoChainId(
  parsed: ParsedWebTokenLogoMirrorPath,
  chainIdOption?: number,
): UniverseChainId | undefined {
  if (parsed.chainId !== undefined) {
    return parsed.chainId
  }
  if (chainIdOption !== undefined && isUniverseChainId(chainIdOption)) {
    return chainIdOption
  }
  return undefined
}

function appendGithubFallbacksForParsedPath(
  extras: string[],
  parsed: ParsedWebTokenLogoMirrorPath,
  effective: string,
  chainIdOption?: number,
): void {
  const cid = resolveLogoChainId(parsed, chainIdOption)
  if (cid !== undefined) {
    const gh = buildUniswapAssetsMasterLogoUrl(cid, parsed.addressLower)
    if (gh && gh !== effective) {
      extras.push(gh)
    }
    extras.push(...sameAddressEthereumBridgedHttpsOnly(cid, parsed.addressLower))
    return
  }
  const eth = buildUniswapEthereumMainnetAssetsLogoUrl(parsed.addressLower)
  if (eth && eth !== effective) {
    extras.push(eth)
  }
}

function githubHttpsForParsedMirror(
  parsed: ParsedWebTokenLogoMirrorPath,
  chainIdOption?: number,
): string | null {
  const cid = resolveLogoChainId(parsed, chainIdOption)
  if (cid !== undefined) {
    return buildUniswapAssetsMasterLogoUrl(cid, parsed.addressLower)
  }
  return buildUniswapEthereumMainnetAssetsLogoUrl(parsed.addressLower)
}

/**
 * URL-only logo resolution for {@link SplitLogo}: pass through normalized URL; when the URL matches a
 * local mirror path (legacy `/web/token-logos/{chain}_{addr}.ext` or S3-key `/web/token-icons.s3.amazonaws.com/{addr}.ext`),
 * append Uniswap assets GitHub HTTPS fallbacks. For S3-key paths without chain in the URL, pass `chainId`
 * when known so the correct per-network assets URL is included.
 */
export function buildPreferredTokenLogoSourcesFromUrl(
  logoUrl: string | null | undefined,
  options?: { preferPublicWeb?: boolean; chainId?: number },
): { uri: string | undefined; fallbackSrcs: string[] } {
  const raw = trimmedNonEmptyOrUndefined(logoUrl)
  if (!raw) {
    return { uri: undefined, fallbackSrcs: [] }
  }
  const normalized = normalizeTokenLogoUrl(raw)
  const effective = normalized ?? raw
  const extras: string[] = []
  // Sparse mirror: never invent `/web/token-logos/{chain}_{addr}.png` for Uniswap assets URLs.
  // Prefer HTTPS (or pass-through) and only add assets fallbacks for convention `/web/token-logos|token-icons…` paths.
  const parsed = parseWebTokenLogosConventionPath(effective)
  if (parsed) {
    appendGithubFallbacksForParsedPath(extras, parsed, effective, options?.chainId)
  }
  if (!isLocalTokenLogosPreferred() && parsed && isPublicWebTokenLogoMirrorPath(effective)) {
    const gh = githubHttpsForParsedMirror(parsed, options?.chainId)
    if (gh && gh !== effective) {
      return { uri: gh, fallbackSrcs: dedupeOrdered([...extras, effective]) }
    }
  }

  return { uri: effective, fallbackSrcs: dedupeOrdered(extras) }
}
