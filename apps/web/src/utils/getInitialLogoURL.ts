import { CELO_LOGO, ETH_LOGO } from 'ui/src/assets'
import { isCelo, nativeOnChain } from 'uniswap/src/constants/tokens'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { isAddress } from 'utilities/src/addresses'
import { getProxiedImageUrl } from 'uniswap/src/utils/getProxiedImageUrl'

/**
 * Get token logo URL with fallback strategy:
 * 1. Try local logo from /web/token-logos/{chainId}_{address}.png
 * 2. For native tokens, fallback to chain's native currency logo
 * 3. Fallback to backupImg if provided
 * 4. Fallback to Uniswap assets repo on GitHub
 */
export function getInitialLogoUrl(
  address?: string | null,
  chainId?: number | null,
  backupImg?: string | null,
) {
  const networkName = isUniverseChainId(chainId)
    ? getChainInfo(chainId).assetRepoNetworkName ?? 'ethereum'
    : 'ethereum'
  const checksummedAddress = isAddress(address)

  // Special handling for Celo wrapped native token
  if (chainId && isCelo(chainId) && address === nativeOnChain(chainId).wrapped.address) {
    return CELO_LOGO
  }

  // Check if this is a native token (0xeeee... or 0x0000...)
  const isNativeToken =
    address === DEFAULT_NATIVE_ADDRESS ||
    address === '0x0000000000000000000000000000000000000000' ||
    address === null ||
    address === undefined

  if (checksummedAddress && chainId) {
    // For native tokens, use chain's native currency logo directly to prevent 404 errors
    // This is especially important for unknown chains (like 5001, 5002) that don't have local logos
    if (isNativeToken) {
      if (isUniverseChainId(chainId)) {
        const chainInfo = getChainInfo(chainId)
        const nativeLogo = chainInfo?.nativeCurrency?.logo
        if (nativeLogo) {
          // Use chain's native currency logo directly instead of trying local path first
          return nativeLogo
        }
      }
      // For unknown chains or chains without specific native logo, use ETH logo as fallback
      return ETH_LOGO
    }

    // 1. Try local logo first: /web/token-logos/{chainId}_{address}.png
    const localLogoPath = `/web/token-logos/${chainId}_${checksummedAddress}.png`
    // Priority: local logo > backupImg > GitHub
    // Return local path first (components can handle 404 fallback via onerror)
    return localLogoPath
  } else if (backupImg) {
    // If no chainId/address, use backupImg if available
    return backupImg
  } else if (checksummedAddress) {
    // Fallback to GitHub Uniswap assets repo
    // Proxy the external URL to avoid CORS issues
    const githubUrl = `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${networkName}/assets/${checksummedAddress}/logo.png`
    return getProxiedImageUrl(githubUrl) || githubUrl
  } else if (isNativeToken && isUniverseChainId(chainId)) {
    // For native tokens without address, use chain's native currency logo
    const chainInfo = getChainInfo(chainId)
    return chainInfo?.nativeCurrency?.logo ?? ETH_LOGO
  }

  return undefined
}
