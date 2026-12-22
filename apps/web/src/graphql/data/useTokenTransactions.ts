import { ApolloError } from '@apollo/client'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import { useCallback, useMemo, useRef } from 'react'
import {
  asApolloTransactionFetchMore,
  protocolTransactionFetchMoreConfig,
  runMultiProtocolTransactionFetchMore,
} from 'graphql/data/transactionLoadMore'
import { dedupePoolTransactions } from 'graphql/data/mergePoolTransactions'
import {
  Chain,
  PoolTransaction,
  PoolTransactionType,
  PoolTxFragment,
  useV2TokenTransactionsQuery,
  useV3TokenTransactionsQuery,
  useV4TokenTransactionsQuery,
  type V2TokenTransactionsQuery,
  type V3TokenTransactionsQuery,
  type V4TokenTransactionsQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'

export enum TokenTransactionType {
  BUY = 'Buy',
  SELL = 'Sell',
}

const TokenTransactionDefaultQuerySize = 25

export function useTokenTransactions(
  address: string,
  chainId: UniverseChainId,
  filter: TokenTransactionType[] = [TokenTransactionType.BUY, TokenTransactionType.SELL],
): {
  transactions: PoolTransaction[]
  loading: boolean
  errorV2?: ApolloError
  errorV3?: ApolloError
  errorV4?: ApolloError
  loadMore: (options: { onComplete?: () => void }) => void
} {
  const { defaultChainId } = useEnabledChains()
  const isWindowVisible = useIsWindowVisible()
  const {
    data: dataV4,
    loading: loadingV4,
    fetchMore: fetchMoreV4,
    error: errorV4,
  } = useV4TokenTransactionsQuery({
    variables: {
      address: address.toLowerCase(),
      chain: toGraphQLChain(chainId ?? defaultChainId),
      first: TokenTransactionDefaultQuerySize,
    },
    skip: !isWindowVisible,
  })
  const {
    data: dataV3,
    loading: loadingV3,
    fetchMore: fetchMoreV3,
    error: errorV3,
  } = useV3TokenTransactionsQuery({
    variables: {
      address: address.toLowerCase(),
      chain: toGraphQLChain(chainId ?? defaultChainId),
      first: TokenTransactionDefaultQuerySize,
    },
    skip: !isWindowVisible,
  })
  const {
    data: dataV2,
    loading: loadingV2,
    error: errorV2,
    fetchMore: fetchMoreV2,
  } = useV2TokenTransactionsQuery({
    variables: {
      address: address.toLowerCase(),
      first: TokenTransactionDefaultQuerySize,
      chain: toGraphQLChain(chainId),
    },
    skip: !isWindowVisible,
  })
  const loadingMoreV4 = useRef(false)
  const loadingMoreV3 = useRef(false)
  const loadingMoreV2 = useRef(false)
  const querySizeRef = useRef(TokenTransactionDefaultQuerySize)
  const loadMore = useCallback(
    ({ onComplete }: { onComplete?: () => void }) => {
      if (loadingMoreV4.current || loadingMoreV3.current || loadingMoreV2.current) {
        return
      }
      querySizeRef.current += TokenTransactionDefaultQuerySize
      if (!isWindowVisible) {
        onComplete?.()
        return
      }

      runMultiProtocolTransactionFetchMore(
        [
          protocolTransactionFetchMoreConfig<V4TokenTransactionsQuery, V4TokenTransactionsQuery>({
            slot: loadingMoreV4,
            transactions: dataV4?.token?.v4Transactions,
            fetchMore: asApolloTransactionFetchMore<V4TokenTransactionsQuery, V4TokenTransactionsQuery>(
              fetchMoreV4,
            ),
            buildVariables: (cursor) => ({ cursor }),
            updateQuery: (prev, { fetchMoreResult }) => {
              if (!fetchMoreResult) {
                return prev
              }
              return {
                token: {
                  ...prev.token,
                  id: prev?.token?.id ?? '',
                  chain: prev?.token?.chain ?? Chain.Ethereum,
                  v4Transactions: [
                    ...(prev.token?.v4Transactions ?? []),
                    ...(fetchMoreResult.token?.v4Transactions ?? []),
                  ],
                },
              }
            },
          }),
          protocolTransactionFetchMoreConfig<V3TokenTransactionsQuery, V3TokenTransactionsQuery>({
            slot: loadingMoreV3,
            transactions: dataV3?.token?.v3Transactions,
            fetchMore: asApolloTransactionFetchMore<V3TokenTransactionsQuery, V3TokenTransactionsQuery>(
              fetchMoreV3,
            ),
            buildVariables: (cursor) => ({ cursor }),
            updateQuery: (prev, { fetchMoreResult }) => {
              if (!fetchMoreResult) {
                return prev
              }
              return {
                token: {
                  ...prev.token,
                  id: prev?.token?.id ?? '',
                  chain: prev?.token?.chain ?? Chain.Ethereum,
                  v3Transactions: [
                    ...(prev.token?.v3Transactions ?? []),
                    ...(fetchMoreResult.token?.v3Transactions ?? []),
                  ],
                },
              }
            },
          }),
          protocolTransactionFetchMoreConfig<V2TokenTransactionsQuery, V2TokenTransactionsQuery>({
            slot: loadingMoreV2,
            transactions: dataV2?.token?.v2Transactions,
            fetchMore: asApolloTransactionFetchMore<V2TokenTransactionsQuery, V2TokenTransactionsQuery>(
              fetchMoreV2,
            ),
            buildVariables: (cursor) => ({ cursor }),
            updateQuery: (prev, { fetchMoreResult }) => {
              if (!fetchMoreResult) {
                return prev
              }
              return {
                token: {
                  ...prev.token,
                  id: prev?.token?.id ?? '',
                  chain: prev?.token?.chain ?? Chain.Ethereum,
                  v2Transactions: [
                    ...(prev.token?.v2Transactions ?? []),
                    ...(fetchMoreResult.token?.v2Transactions ?? []),
                  ],
                },
              }
            },
          }),
        ],
        onComplete,
      )
    },
    [
      dataV2?.token?.v2Transactions,
      dataV3?.token?.v3Transactions,
      dataV4?.token?.v4Transactions,
      fetchMoreV2,
      fetchMoreV3,
      fetchMoreV4,
      isWindowVisible,
    ],
  )

  const filterTransaction = useCallback(
    (tx: PoolTxFragment | undefined): tx is PoolTxFragment => {
      if (!tx) {
        return false
      }
      const tokenBeingSold = parseFloat(tx.token0Quantity) > 0 ? tx.token0 : tx.token1
      const isSell = tokenBeingSold.address?.toLowerCase() === address.toLowerCase()
      return (
        tx.type === PoolTransactionType.Swap &&
        filter.includes(isSell ? TokenTransactionType.SELL : TokenTransactionType.BUY)
      )
    },
    [address, filter],
  )

  const transactions = useMemo(
    () =>
      dedupePoolTransactions(
        [
          ...(dataV4?.token?.v4Transactions ?? []),
          ...(dataV3?.token?.v3Transactions ?? []),
          ...(dataV2?.token?.v2Transactions ?? []),
        ].filter(filterTransaction),
      )
        .sort((a, b): number =>
          a?.timestamp && b?.timestamp ? b.timestamp - a.timestamp : a?.timestamp === null ? -1 : 1,
        )
        .slice(0, querySizeRef.current),
    [
      dataV2?.token?.v2Transactions,
      dataV3?.token?.v3Transactions,
      dataV4?.token?.v4Transactions,
      filterTransaction,
    ],
  )

  return useMemo<{
    transactions: PoolTransaction[]
    loading: boolean
    errorV2?: ApolloError
    errorV3?: ApolloError
    errorV4?: ApolloError
    loadMore: (options: { onComplete?: () => void }) => void
  }>(() => {
    return {
      transactions: transactions.filter((tx): tx is PoolTransaction => tx !== undefined),
      loading: loadingV4 || loadingV3 || loadingV2 || !isWindowVisible,
      errorV2,
      errorV3,
      errorV4,
      loadMore,
    }
  }, [
    transactions,
    loadingV4,
    loadingV3,
    loadingV2,
    isWindowVisible,
    loadMore,
    errorV2,
    errorV3,
    errorV4,
  ])
}
