/**
 * Chain display name for API responses (chainName / chainLabel).
 * Aligned with Trading API createSwappableToken: getBackendChainInfoFromChainId(chainId)?.label ?? `Chain ${chainId}`.
 * Used by ConnectRPC ExploreStats, TokenRankings, SearchTokens, ProtocolStats, Pools, Positions, etc.
 */

import { CHAIN_TO_CHAIN_ID } from '../constants/chainAddresses.js'
import type { Chain } from '../types/chain.js'
import { getBackendChainInfoFromChainId } from '../types/chainInfo.types.js'

/**
 * Returns display name for a chain by chainId (e.g. "Arbitrum One", "Ethereum").
 * Same logic as createSwappableToken in tradingApi/utils/createSwappableToken.ts.
 */
export function getChainDisplayName(chainId: number): string {
  const info = getBackendChainInfoFromChainId(chainId)
  return info?.label ?? `Chain ${chainId}`
}

/**
 * Returns display name for a chain by Chain enum string (e.g. "ETHEREUM" -> "Ethereum").
 * Used when response only has chain (string) and not chainId.
 */
export function getChainDisplayNameFromChain(chain: string): string {
  if (!chain || typeof chain !== 'string') {
    return 'Unknown'
  }
  const chainUpper = chain.toUpperCase() as Chain
  const chainId = CHAIN_TO_CHAIN_ID[chainUpper]
  if (chainId !== undefined) {
    return getChainDisplayName(chainId)
  }
  return `Chain ${chain}`
}
