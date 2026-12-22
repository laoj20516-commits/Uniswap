import { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * Folder name under `Uniswap/assets` `blockchains/` for token logos.
 * Keep in sync with `assetRepoNetworkName` in `chainInfo.ts` (same string values).
 */
export function getAssetRepoNetworkFolderForUniswapAssets(
  chainId: UniverseChainId,
): string | undefined {
  switch (chainId) {
    case UniverseChainId.Mainnet:
      return 'ethereum'
    case UniverseChainId.ArbitrumOne:
      return 'arbitrum'
    case UniverseChainId.Avalanche:
      return 'avalanchec'
    case UniverseChainId.Base:
      return 'base'
    case UniverseChainId.Blast:
      return 'blast'
    case UniverseChainId.Bnb:
      return 'smartchain'
    case UniverseChainId.Celo:
      return 'celo'
    case UniverseChainId.Monad:
      return 'monad'
    case UniverseChainId.Optimism:
      return 'optimism'
    case UniverseChainId.Polygon:
      return 'polygon'
    case UniverseChainId.Soneium:
      return 'soneium'
    case UniverseChainId.Solana:
      return 'solana'
    case UniverseChainId.Unichain:
      return 'unichain'
    case UniverseChainId.WorldChain:
      return 'worldcoin'
    case UniverseChainId.Zksync:
      return 'zksync'
    case UniverseChainId.Zora:
      return 'zora'
    case UniverseChainId.Sepolia:
    case UniverseChainId.UnichainSepolia:
      return undefined
    default: {
      const _exhaustive: never = chainId
      return _exhaustive
    }
  }
}
