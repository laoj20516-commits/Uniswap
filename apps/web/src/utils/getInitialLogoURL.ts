import { CELO_LOGO, ETH_LOGO } from 'ui/src/assets'
import { isCelo, nativeOnChain } from 'uniswap/src/constants/tokens'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { isAddress } from 'utilities/src/addresses'

function getLocalTokenLogosPublicPath(chainId: number, tokenAddress: string): string | undefined {
  const addr = isAddress(tokenAddress)
  if (!addr) {
    return undefined
  }
  return `/web/token-logos/${chainId}_${addr.toLowerCase()}.png`
}

/**
 * Get token logo URL with fallback strategy:
 * 1. ERC20：`/web/token-logos/{chainId}_{address}.png`（若已同步到 public）
 * 2. 原生币：链上 native logo / ETH
 * 3. backupImg / GitHub 原始 URL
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

    const tokenLogosPath = getLocalTokenLogosPublicPath(chainId, checksummedAddress)
    if (tokenLogosPath) {
      return tokenLogosPath
    }
    return undefined
  } else if (backupImg) {
    // If no chainId/address, use backupImg if available
    return backupImg
  } else if (checksummedAddress) {
    const githubUrl = `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${networkName}/assets/${checksummedAddress}/logo.png`
    return githubUrl
  } else if (isNativeToken && isUniverseChainId(chainId)) {
    // For native tokens without address, use chain's native currency logo
    const chainInfo = getChainInfo(chainId)
    return chainInfo?.nativeCurrency?.logo ?? ETH_LOGO
  }

  return undefined
}
