import { ApolloQueryResult, OperationVariables } from '@apollo/client'
import { useCallback } from 'react'
import { useCurrencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { usePortfolioBalancesForAddressById } from 'uniswap/src/components/TokenSelector/hooks/usePortfolioBalancesForAddressById'
import { useTrendingTokensCurrencyInfos } from 'uniswap/src/components/TokenSelector/hooks/useTrendingTokensCurrencyInfos'
import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { Address } from 'viem'

type Maybe<T> = T | null | undefined

export function useTrendingTokensOptions(
  address: Address | undefined,
  chainFilter: Maybe<UniverseChainId>,
): GqlResult<TokenOption[] | undefined> {
  const {
    data: portfolioBalancesById,
    error: portfolioBalancesByIdError,
    refetch: portfolioBalancesByIdRefetch,
    loading: loadingPorfolioBalancesById,
  } = usePortfolioBalancesForAddressById(address)

  const {
    data: tokens,
    error: tokensError,
    refetch: refetchTokens,
    loading: loadingTokens,
  } = useTrendingTokensCurrencyInfos(chainFilter)

  const tokenOptions = useCurrencyInfosToTokenOptions({ currencyInfos: tokens, portfolioBalancesById })

  const refetch = useCallback(
    async (_variables?: Partial<OperationVariables>): Promise<ApolloQueryResult<TokenOption[] | undefined>> => {
      await Promise.all([
        portfolioBalancesByIdRefetch?.(_variables),
        refetchTokens?.(),
      ])
      return {
        data: tokenOptions,
        loading: false,
        networkStatus: 7,
      } as ApolloQueryResult<TokenOption[] | undefined>
    },
    [portfolioBalancesByIdRefetch, refetchTokens, tokenOptions],
  )

  const error =
    (!portfolioBalancesById ? portfolioBalancesByIdError : undefined) || (!tokenOptions ? tokensError : undefined)

  return {
    data: tokenOptions,
    refetch,
    error,
    loading: loadingPorfolioBalancesById || loadingTokens,
  }
}
