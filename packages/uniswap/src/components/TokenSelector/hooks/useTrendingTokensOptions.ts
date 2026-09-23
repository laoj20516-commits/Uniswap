import { ApolloQueryResult, OperationVariables } from '@apollo/client'
import { useCallback } from 'react'
import { useCurrencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { usePortfolioBalancesForAddressById } from 'uniswap/src/components/TokenSelector/hooks/usePortfolioBalancesForAddressById'
import { useTrendingTokensCurrencyInfos } from 'uniswap/src/components/TokenSelector/hooks/useTrendingTokensCurrencyInfos'
import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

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

  const tokenOptions = useCurrencyInfosToTokenOptions({
    currencyInfos: tokens,
    portfolioBalancesById,
  })

  // Mirror TokenSelectorSwapOutputList: once trending token options exist, do not block the list on
  // portfolio balance fetch (show tokens with empty balances while portfolio resolves or errors).
  // Apollo can keep `loading` true briefly after an error when `notifyOnNetworkStatusChange` is on;
  // once we have a terminal `error`, that source should not keep the combined loading flag true.
  const loading =
    tokenOptions != null
      ? false
      : (loadingPorfolioBalancesById && !portfolioBalancesByIdError) ||
        (loadingTokens && !tokensError)

  const refetch = useCallback(
    async (
      _variables?: Partial<OperationVariables>,
    ): Promise<ApolloQueryResult<TokenOption[] | undefined>> => {
      await Promise.all([
        address ? portfolioBalancesByIdRefetch?.(_variables) : Promise.resolve(),
        refetchTokens?.(),
      ])
      return {
        data: tokenOptions,
        loading: false,
        networkStatus: 7,
      } as ApolloQueryResult<TokenOption[] | undefined>
    },
    [address, portfolioBalancesByIdRefetch, refetchTokens, tokenOptions],
  )

  // Use `== null` (not `!x`) so an empty map `{}` from a successful "no balances" response is not
  // treated as missing data; only `undefined`/`null` should surface portfolio-layer errors here.
  const error =
    (portfolioBalancesById == null ? portfolioBalancesByIdError : undefined) ||
    (tokenOptions == null ? tokensError : undefined)

  return {
    data: tokenOptions,
    refetch,
    error,
    loading,
  }
}
