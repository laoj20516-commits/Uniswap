import { useMemo } from 'react'
import { filter } from 'uniswap/src/components/TokenSelector/filter'
import { useAllCommonBaseCurrencies } from 'uniswap/src/components/TokenSelector/hooks/useAllCommonBaseCurrencies'
import { useCommonTokensOptions } from 'uniswap/src/components/TokenSelector/hooks/useCommonTokensOptions'
import {
  isTokenExcludedFromQuickSelect,
  useQuickSelectExcludedTokens,
} from 'uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'
import { currencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { Address } from 'viem'

export function useCommonTokensOptionsWithFallback(
  address: Address | undefined,
  chainFilter: UniverseChainId | null,
): GqlResult<TokenOption[] | undefined> {
  const { data, error, refetch, loading } = useCommonTokensOptions(address, chainFilter)
  const { data: commonBaseCurrencies } = useAllCommonBaseCurrencies()
  const excludedTokens = useQuickSelectExcludedTokens()

  const commonBases = useMemo(() => {
    if (!chainFilter || !commonBaseCurrencies?.length) {return undefined}
    const filtered = commonBaseCurrencies.filter((currency) => {
      if (currency.currency.isNative) {return true}
      return !isTokenExcludedFromQuickSelect(
        currency.currency.chainId,
        currency.currency.address,
        excludedTokens,
      )
    })
    const tokenOptions = currencyInfosToTokenOptions(filtered)
    return filter(tokenOptions ?? null, chainFilter)
  }, [chainFilter, commonBaseCurrencies, excludedTokens])

  // Use fallback if: data is empty/undefined and we have common bases from useAllCommonBaseCurrencies
  const shouldFallback = (data?.length === 0 || (!data && !loading)) && commonBases?.length

  return useMemo(
    () => ({
      data: shouldFallback ? commonBases : data,
      error: shouldFallback ? undefined : error,
      refetch,
      loading,
    }),
    [commonBases, data, error, loading, refetch, shouldFallback],
  )
}
