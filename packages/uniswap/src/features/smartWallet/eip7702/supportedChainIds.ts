import { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * EVM chains where the product supports EIP-7702 smart-wallet flows (encode_7702 / swap_7702 / delegation).
 * Keep in sync with `backend/src/constants/eip7702SupportedChains.ts`.
 */
export const EIP7702_SUPPORTED_CHAIN_IDS: readonly UniverseChainId[] = [
  UniverseChainId.Mainnet,
  UniverseChainId.Sepolia,
  UniverseChainId.Optimism,
  UniverseChainId.ArbitrumOne,
  UniverseChainId.Base,
  UniverseChainId.Polygon,
  UniverseChainId.Bnb,
  UniverseChainId.Blast,
  UniverseChainId.Avalanche,
  UniverseChainId.Celo,
  UniverseChainId.WorldChain,
  UniverseChainId.Unichain,
  UniverseChainId.Zora,
  UniverseChainId.Zksync,
  UniverseChainId.Soneium,
] as const

const EIP7702_SUPPORTED_SET = new Set<number>(EIP7702_SUPPORTED_CHAIN_IDS)

export function isEip7702SupportedChainId(chainId: number | undefined): chainId is UniverseChainId {
  return chainId != null && EIP7702_SUPPORTED_SET.has(chainId)
}
