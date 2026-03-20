/**
 * Chain display name for API responses (chainName / chainLabel).
 * Aligned with Trading API createSwappableToken: getBackendChainInfoFromChainId(chainId)?.label ?? `Chain ${chainId}`.
 * Used by ConnectRPC ExploreStats, TokenRankings, SearchTokens, ProtocolStats, Pools, Positions, etc.
 */

import { getChainId, validateChain } from '../graphql/services/chainService.js'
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
  try {
    const chainId = getChainId(validateChain(chain, 'chain'))
    return getChainDisplayName(chainId)
  } catch {
    return `Chain ${chain}`
  }
}
