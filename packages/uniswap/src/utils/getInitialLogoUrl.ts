import { isCelo, nativeOnChain } from 'uniswap/src/constants/tokens'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId, UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  buildNativeUniswapAssetsHttps,
  buildUniswapAssetsMasterLogoUrl,
  buildUniswapEthereumMainnetAssetsLogoUrl,
  preferLocalWebMirrorForLogoUrl,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources.shared'
import { isAddress } from 'utilities/src/addresses'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'
import { isNativeTokenAddressInput } from 'utilities/src/tokens/constants'
import { normalizeTokenLogoUrl } from 'utilities/src/tokens/tokenLogoUrl'

/**
 * Uniswap assets GitHub logo for an ERC‑20 — same path as {@link buildUniswapAssetsMasterLogoUrl} /
 * {@link buildPreferredTokenLogoSources} (EIP‑55 folder segment on GitHub; input may be any casing).
 */
function erc20UniswapAssetsGithubUrl(
  chainId: number | null | undefined,
  checksummed: `0x${string}`,
): string {
  const lower = checksummed.toLowerCase()
  if (isUniverseChainId(chainId)) {
    const u = buildUniswapAssetsMasterLogoUrl(chainId, lower)
    if (u) {
      return u
    }
  }
  return buildUniswapEthereumMainnetAssetsLogoUrl(lower)
}

function mainnetNativeLogoHttpsFallback(): string | undefined {
  return buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet) ?? undefined
}

function isCeloWrappedNativeCase(
  address: string | null | undefined,
  chainId: number | null | undefined,
): boolean {
  return !!(chainId && isCelo(chainId) && address === nativeOnChain(chainId).wrapped.address)
}

function logoUrlForCeloWrappedNative(chainId: number): string | undefined {
  const wrapped = isAddress(nativeOnChain(chainId).wrapped.address)
  if (wrapped && isUniverseChainId(chainId)) {
    return buildUniswapAssetsMasterLogoUrl(chainId, wrapped.toLowerCase()) ?? undefined
  }
  return undefined
}

/**
 * Native / “no contract address” inputs for preload URLs.
 * - `null` / `undefined`: treat as native (GraphQL may omit address for native).
 * - Non-empty strings: {@link trimmedNonEmptyOrUndefined} — `''` or whitespace-only is **not** native
 *   (avoids accidental spaces); then {@link isNativeTokenAddressInput} (`NATIVE`, zero sentinel, …)
 *   and EIP‑55 variants of {@link DEFAULT_NATIVE_ADDRESS}.
 */
function isNativeAddressPlaceholder(address: string | null | undefined): boolean {
  if (address === null || address === undefined) {
    return true
  }
  const t = trimmedNonEmptyOrUndefined(address)
  if (t === undefined) {
    return false
  }
  if (isNativeTokenAddressInput(t)) {
    return true
  }
  return t.toLowerCase() === DEFAULT_NATIVE_ADDRESS.toLowerCase()
}

function nativeUniverseLogoOrFallback(chainId: UniverseChainId): string | undefined {
  return (
    preferLocalWebMirrorForLogoUrl(buildNativeUniswapAssetsHttps(chainId) ?? undefined) ??
    preferLocalWebMirrorForLogoUrl(mainnetNativeLogoHttpsFallback())
  )
}

function resolveWhenChecksummedWithChain(
  checksummedAddress: `0x${string}`,
  chainId: number,
  isNativeToken: boolean,
  normalizedBackup: string | undefined,
): string | undefined {
  if (isNativeToken) {
    if (isUniverseChainId(chainId)) {
      return nativeUniverseLogoOrFallback(chainId)
    }
    return mainnetNativeLogoHttpsFallback()
  }
  if (normalizedBackup) {
    return normalizedBackup
  }
  return erc20UniswapAssetsGithubUrl(chainId, checksummedAddress)
}

/**
 * Web token-details preload: **HTTPS (or data:) string only** — suitable for `img` / navigation state.
 * Native marks resolve via {@link buildNativeUniswapAssetsHttps} (chain `nativeCurrency.logo` URL when
 * available, then public native token-icons for symbols like ETH, then wrapped-native Uniswap/assets).
 *
 * - **backupImg** is normalized via {@link normalizeTokenLogoUrl} (trim, loopback `/web/` → root-relative; empty → undefined).
 * - **ERC‑20 GitHub fallback** uses {@link buildUniswapAssetsMasterLogoUrl} when `chainId` is a universe id.
 *
 * @see `apps/web/src/components/Logo/queryTokenLogoResolve.ts` — `resolveQueryTokenLogo` for Explore `TokenStat` / Gql `SearchToken` → `TokenLogo` props (same `normalize` + `buildPreferred*` graph).
 */
export function getInitialLogoUrl(
  address?: string | null,
  chainId?: number | null,
  backupImg?: string | null,
): string | undefined {
  const normalizedBackup = normalizeTokenLogoUrl(backupImg ?? undefined)
  const checksummedAddress = isAddress(address)

  if (isCeloWrappedNativeCase(address, chainId)) {
    return logoUrlForCeloWrappedNative(chainId as number)
  }

  const isNativeToken = isNativeAddressPlaceholder(address)

  if (checksummedAddress && chainId) {
    return resolveWhenChecksummedWithChain(
      checksummedAddress,
      chainId,
      isNativeToken,
      normalizedBackup,
    )
  }

  if (normalizedBackup) {
    return normalizedBackup
  }
  if (checksummedAddress) {
    return erc20UniswapAssetsGithubUrl(chainId, checksummedAddress)
  }
  if (isNativeToken && isUniverseChainId(chainId)) {
    return nativeUniverseLogoOrFallback(chainId)
  }

  return undefined
}
