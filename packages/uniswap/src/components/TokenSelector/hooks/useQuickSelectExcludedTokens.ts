import {
  DynamicConfigs,
  QuickSelectExcludedTokensConfigKey,
  QuickSelectExcludedTokenItem,
  QuickSelectExcludedTokensValType,
} from 'uniswap/src/features/gating/configs'
import { useDynamicConfigValue } from 'uniswap/src/features/gating/hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'
import { Address } from 'viem'

// Default: USDT on Unichain - insufficient liquidity for swapping at launch (WEB-6284)
const DEFAULT_EXCLUDED_TOKENS: QuickSelectExcludedTokenItem[] = [
  { chainId: UniverseChainId.Unichain, address: '0x588ce4f028d8e7b53b687865d6a67b3a54c75518' },
]

function isQuickSelectExcludedTokensValType(x: unknown): x is QuickSelectExcludedTokensValType {
  return (
    Array.isArray(x) &&
    x.every(
      (item: unknown): item is QuickSelectExcludedTokenItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as QuickSelectExcludedTokenItem).chainId === 'number' &&
        typeof (item as QuickSelectExcludedTokenItem).address === 'string',
    )
  )
}

/**
 * Returns tokens to exclude from Token Selector quick-select (common tokens).
 * Configured via Statsig dynamic config "quick_select_excluded_tokens" for remote control.
 * Used when tokens have insufficient swap liquidity or need to be hidden.
 */
export function useQuickSelectExcludedTokens(): QuickSelectExcludedTokenItem[] {
  return useDynamicConfigValue<
    DynamicConfigs.QuickSelectExcludedTokens,
    QuickSelectExcludedTokensConfigKey.ExcludedTokens,
    QuickSelectExcludedTokensValType
  >(
    DynamicConfigs.QuickSelectExcludedTokens,
    QuickSelectExcludedTokensConfigKey.ExcludedTokens,
    DEFAULT_EXCLUDED_TOKENS,
    isQuickSelectExcludedTokensValType,
  )
}

/** Returns true if the token (chainId + address) should be excluded from quick-select */
export function isTokenExcludedFromQuickSelect(
  chainId: number,
  address: Address | string | undefined,
  excludedTokens: QuickSelectExcludedTokenItem[],
): boolean {
  if (!address || typeof address !== 'string') {return false}
  return excludedTokens.some(
    (excluded) => excluded.chainId === chainId && areAddressesEqual(excluded.address as Address, address as Address),
  )
}
