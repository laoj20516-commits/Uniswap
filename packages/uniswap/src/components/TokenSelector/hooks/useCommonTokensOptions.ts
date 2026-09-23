import { ApolloQueryResult, OperationVariables } from '@apollo/client'
import { useCallback, useMemo } from 'react'
import { filter } from 'uniswap/src/components/TokenSelector/filter'
import { useAllCommonBaseCurrencies } from 'uniswap/src/components/TokenSelector/hooks/useAllCommonBaseCurrencies'
import { useCurrencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { usePortfolioBalancesForAddressById } from 'uniswap/src/components/TokenSelector/hooks/usePortfolioBalancesForAddressById'
import {
  isTokenExcludedFromQuickSelect,
  useQuickSelectExcludedTokens,
} from 'uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'
import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

export function useCommonTokensOptions(
  address: Address | undefined,
  chainFilter: UniverseChainId | null,
): GqlResult<TokenOption[] | undefined> {
  const {
    data: portfolioBalancesById,
    error: portfolioBalancesByIdError,
    refetch: portfolioBalancesByIdRefetch,
    loading: loadingPorfolioBalancesById,
  } = usePortfolioBalancesForAddressById(address)

  const {
    data: commonBaseCurrencies,
    error: commonBaseCurrenciesError,
    refetch: refetchCommonBaseCurrencies,
    loading: loadingCommonBaseCurrencies,
  } = useAllCommonBaseCurrencies()

  const excludedTokens = useQuickSelectExcludedTokens()
  const filteredCommonBaseCurrencies = useMemo(() => {
    return commonBaseCurrencies?.filter((currency) => {
      if (currency.currency.isNative) {
        return true
      }
      return !isTokenExcludedFromQuickSelect(
        currency.currency.chainId,
        currency.currency.address,
        excludedTokens,
      )
    })
  }, [commonBaseCurrencies, excludedTokens])

  const commonBaseTokenOptions = useCurrencyInfosToTokenOptions({
    currencyInfos: filteredCommonBaseCurrencies,
    portfolioBalancesById,
  })

  const error =
    (!portfolioBalancesById && portfolioBalancesByIdError) ||
    (!commonBaseCurrencies && commonBaseCurrenciesError)

  const filteredCommonBaseTokenOptions = useMemo(
    () => commonBaseTokenOptions && filter(commonBaseTokenOptions, chainFilter),
    [chainFilter, commonBaseTokenOptions],
  )

  const refetch = useCallback(
    async (
      _variables?: Partial<OperationVariables>,
    ): Promise<ApolloQueryResult<TokenOption[] | undefined>> => {
      await Promise.all([
        address ? portfolioBalancesByIdRefetch?.(_variables) : Promise.resolve(),
        refetchCommonBaseCurrencies?.(_variables),
      ])
      return {
        data: filteredCommonBaseTokenOptions ?? [],
        loading: false,
        networkStatus: 7, // ready
      } as ApolloQueryResult<TokenOption[] | undefined>
    },
    [
      address,
      portfolioBalancesByIdRefetch,
      refetchCommonBaseCurrencies,
      filteredCommonBaseTokenOptions,
    ],
  )

  return useMemo(
    () => ({
      data: filteredCommonBaseTokenOptions,
      refetch,
      error: error || undefined,
      loading: loadingPorfolioBalancesById || loadingCommonBaseCurrencies,
    }),
    [
      error,
      loadingCommonBaseCurrencies,
      loadingPorfolioBalancesById,
      filteredCommonBaseTokenOptions,
      refetch,
    ],
  )
}
