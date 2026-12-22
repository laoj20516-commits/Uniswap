import { useMemo } from 'react'
import { buildCommonBasesTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/buildCommonBasesTokenOptions'
import { useAllCommonBaseCurrencies } from 'uniswap/src/components/TokenSelector/hooks/useAllCommonBaseCurrencies'
import { useQuickSelectExcludedTokens } from 'uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import {
  getMaxQuickSelectTokens,
  getQuickSelectLayoutVariant,
  type QuickSelectLayoutVariant,
} from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/quickSelectLayout'

/**
 * Buy-side quick-select rail (DefaultTokenOptions).
 *
 * Official app.uniswap.org: presets follow the sell token's chain — on mainnet ETH that is
 * ETH, USDC, USDT, WBTC, WETH with mainnet network badges (`useAllCommonBaseCurrencies`).
 * Desktop: icons in the buy header; mobile: inline beside the amount field.
 *
 * @see useAllCommonBaseCurrencies
 * @see CurrencyInputPanel (placement by {@link getQuickSelectLayoutVariant})
 */
export function useSwapOutputQuickSelectTokens(enabled: boolean): {
  allCurrencyInfos: CurrencyInfo[]
  numberOfOptions: number
  isLoading: boolean
  layoutVariant: QuickSelectLayoutVariant
  maxTokens: number
} {
  const { input } = useSwapFormContext()
  const { defaultChainId } = useEnabledChains()
  const excludedTokens = useQuickSelectExcludedTokens()
  const { data: commonBaseCurrencies, loading } = useAllCommonBaseCurrencies()

  const chainFilter: UniverseChainId | null = enabled ? input?.chainId ?? defaultChainId : null
  const maxTokens = getMaxQuickSelectTokens()
  const layoutVariant = getQuickSelectLayoutVariant()

  const tokenOptions = useMemo(
    () => buildCommonBasesTokenOptions(commonBaseCurrencies, chainFilter, excludedTokens),
    [commonBaseCurrencies, chainFilter, excludedTokens],
  )

  const allCurrencyInfos = useMemo(() => {
    if (!enabled || loading || !tokenOptions?.length) {
      return []
    }
    return tokenOptions.slice(0, maxTokens).map(({ currencyInfo }) => currencyInfo)
  }, [enabled, loading, maxTokens, tokenOptions])

  return {
    allCurrencyInfos,
    numberOfOptions: allCurrencyInfos.length,
    isLoading: enabled && loading,
    layoutVariant,
    maxTokens,
  }
}
