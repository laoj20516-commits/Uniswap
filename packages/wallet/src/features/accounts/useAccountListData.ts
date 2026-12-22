import { WatchQueryFetchPolicy } from '@apollo/client'
import { useMemo } from 'react'
import { type GqlPollingResult, toGqlPollingResult } from 'uniswap/src/data/gqlResult'
import {
  AccountListQuery,
  useAccountListQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { usePortfolioValueModifiers } from 'uniswap/src/features/dataApi/balances'

export function useAccountListData({
  addresses,
  fetchPolicy,
  notifyOnNetworkStatusChange,
}: {
  addresses: Address[]
  fetchPolicy?: WatchQueryFetchPolicy
  notifyOnNetworkStatusChange?: boolean | undefined
}): GqlPollingResult<AccountListQuery> {
  const { gqlChains } = useEnabledChains()

  const valueModifiers = usePortfolioValueModifiers(addresses)
  const queryResult = useAccountListQuery({
    variables: { addresses, valueModifiers, chains: gqlChains },
    notifyOnNetworkStatusChange,
    fetchPolicy,
  })

  return toGqlPollingResult(queryResult)
}

export function useAccountBalances({
  addresses,
  fetchPolicy,
}: {
  addresses: Address[]
  fetchPolicy?: WatchQueryFetchPolicy
}): {
  balances: number[]
  totalBalance: number
} {
  const accountListData = useAccountListData({
    addresses,
    fetchPolicy,
  })

  const balances = useMemo(() => {
    const data = accountListData.data
    if (!data?.portfolios) {
      return []
    }
    const valuesUnfiltered = data.portfolios
      .map((p) => p?.tokensTotalDenominatedValue?.value)
      .filter((v): v is number => typeof v === 'number')

    return valuesUnfiltered
  }, [accountListData])

  return {
    balances,
    totalBalance: balances.reduce((a, b) => a + b, 0),
  }
}
