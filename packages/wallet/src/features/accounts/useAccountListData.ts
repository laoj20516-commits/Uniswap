import { NetworkStatus, WatchQueryFetchPolicy } from '@apollo/client'
import { useMemo } from 'react'
import {
  AccountListQuery,
  useAccountListQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { GqlResult } from 'uniswap/src/data/types'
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
}): GqlResult<AccountListQuery> & {
  startPolling: (pollInterval: number) => void
  stopPolling: () => void
  networkStatus: NetworkStatus
  refetch: () => void
} {
  const { gqlChains } = useEnabledChains()

  const valueModifiers = usePortfolioValueModifiers(addresses)
  // Type cast to handle Apollo Client type incompatibility between packages (uniswap vs wallet)
  const queryResult = useAccountListQuery({
    variables: { addresses, valueModifiers, chains: gqlChains },
    notifyOnNetworkStatusChange,
    fetchPolicy,
  }) as unknown as GqlResult<AccountListQuery> & {
    startPolling: (pollInterval: number) => void
    stopPolling: () => void
    networkStatus: NetworkStatus
    refetch: () => void
  }

  return queryResult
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
    // Type assertion to handle type incompatibility
    const data = (accountListData as { data?: AccountListQuery }).data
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
