import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import { ExplorerDataType, getExplorerLink } from 'uniswap/src/utils/linking'

/** Block explorer URL for a transaction row (`Table` opens in a new tab). */
export function webTableTransactionRowLink(
  chainId: UniverseChainId,
  transactionHash: string,
): string {
  return getExplorerLink(chainId, transactionHash, ExplorerDataType.TRANSACTION)
}

export function isWebTableExternalRowLink(link: string): boolean {
  return /^https?:\/\//i.test(link)
}
