import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getValidAddress } from 'uniswap/src/utils/addresses'

/**
 * Redux key for `dismissedTokenWarnings[chainId][key]`.
 * EVM: lowercase hex via `getValidAddress`. Solana: base58 mint, case-sensitive — do not run EVM validation.
 */
export function getTokenWarningDismissalKey(
  chainId: number,
  address: string | undefined | null,
): string | null {
  const trimmed = address?.trim()
  if (!trimmed) {
    return null
  }
  if (chainId === UniverseChainId.Solana) {
    return trimmed
  }
  return getValidAddress(trimmed, false)
}
