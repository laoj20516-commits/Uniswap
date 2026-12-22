import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { filter } from 'uniswap/src/components/TokenSelector/filter'
import { currencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { isTokenExcludedFromQuickSelect } from 'uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import type { QuickSelectExcludedTokenItem } from 'uniswap/src/features/gating/quickSelectExcludedTokens'
import { currencyId } from 'uniswap/src/utils/currencyId'

/**
 * Static quick-select list from {@link useAllCommonBaseCurrencies} (official order: ETH, …, USDC, USDT, WBTC, WETH on mainnet).
 * Shared by DefaultTokenOptions and {@link useCommonTokensOptionsWithFallback}.
 */
export function buildCommonBasesTokenOptions(
  commonBaseCurrencies: CurrencyInfo[] | undefined,
  chainFilter: UniverseChainId | null,
  excludedTokens: QuickSelectExcludedTokenItem[],
): TokenOption[] | undefined {
  if (!chainFilter || !commonBaseCurrencies?.length) {
    return undefined
  }

  const seenCurrencyIds = new Set<string>()
  const filtered = commonBaseCurrencies
    .filter((currency) => {
      if (currency.currency.isNative) {
        return true
      }
      return !isTokenExcludedFromQuickSelect(
        currency.currency.chainId,
        currency.currency.address,
        excludedTokens,
      )
    })
    .filter((currency) => {
      const id = currencyId(currency.currency)
      if (!id || seenCurrencyIds.has(id)) {
        return false
      }
      seenCurrencyIds.add(id)
      return true
    })

  const tokenOptions = currencyInfosToTokenOptions(filtered)
  return filter(tokenOptions ?? null, chainFilter)
}
