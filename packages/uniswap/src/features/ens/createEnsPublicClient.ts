import { createPublicClient, http, type PublicClient } from 'viem'
import { mainnet } from 'viem/chains'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'

/** Public client on Ethereum L1 — ENS registry / Universal Resolver always live on mainnet. */
export function createMainnetEnsPublicClient(): PublicClient | null {
  const primary = getChainInfo(UniverseChainId.Mainnet).rpcUrls?.[RPCType.Public]?.http?.[0]
  const fallback = getChainInfo(UniverseChainId.Mainnet).rpcUrls?.[RPCType.PublicAlt]?.http?.[0]
  const url = primary ?? fallback
  if (!url) {
    return null
  }
  return createPublicClient({
    chain: mainnet,
    transport: http(url),
  })
}
