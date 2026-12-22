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
  PoolTransactionSortableField,
  PoolTransactionType,
  PoolTxFragment,
  useV2TransactionsQuery,
  useV3TransactionsQuery,
  useV4TransactionsQuery,
  type V2TransactionsQuery,
  type V3TransactionsQuery,
  type V4TransactionsQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { ApolloError } from '@apollo/client'

export enum TransactionType {
  SWAP = 'Swap',
  ADD = 'Add',
  REMOVE = 'Remove',
}

export const BETypeToTransactionType: { [key: string]: TransactionType } = {
  [PoolTransactionType.Swap]: TransactionType.SWAP,
  [PoolTransactionType.Remove]: TransactionType.REMOVE,
  [PoolTransactionType.Add]: TransactionType.ADD,
}

const ALL_TX_DEFAULT_QUERY_SIZE = 20

export function useAllTransactions(
  chain: Chain,
  filter: TransactionType[] = [TransactionType.SWAP, TransactionType.ADD, TransactionType.REMOVE],
  orderBy?: PoolTransactionSortableField,
  asc?: boolean,
): {
  transactions: PoolTxFragment[]
  loading: boolean
  errorV2?: ApolloError
  errorV3?: ApolloError
  errorV4?: ApolloError
  loadMore: (options: { onComplete?: () => void }) => void
} {
  const isWindowVisible = useIsWindowVisible()

  const {
    data: dataV4,
    loading: loadingV4,
    error: errorV4,
    fetchMore: fetchMoreV4,
  } = useV4TransactionsQuery({
    variables: { chain, first: ALL_TX_DEFAULT_QUERY_SIZE, orderBy: orderBy ?? undefined, asc: asc ?? undefined },
    skip: !isWindowVisible,
  })
  const {
    data: dataV3,
    loading: loadingV3,
    error: errorV3,
    fetchMore: fetchMoreV3,
  } = useV3TransactionsQuery({
    variables: { chain, first: ALL_TX_DEFAULT_QUERY_SIZE, orderBy: orderBy ?? undefined, asc: asc ?? undefined },
    skip: !isWindowVisible,
  })
  const {
    data: dataV2,
    loading: loadingV2,
    error: errorV2,
    fetchMore: fetchMoreV2,
  } = useV2TransactionsQuery({
    variables: { chain, first: ALL_TX_DEFAULT_QUERY_SIZE, orderBy: orderBy ?? undefined, asc: asc ?? undefined },
    skip: !isWindowVisible,
  })

  const loadingMoreV4 = useRef(false)
  const loadingMoreV3 = useRef(false)
  const loadingMoreV2 = useRef(false)
  const querySizeRef = useRef(ALL_TX_DEFAULT_QUERY_SIZE)
  const loadMore = useCallback(
    ({ onComplete }: { onComplete?: () => void }) => {
      if (loadingMoreV4.current || loadingMoreV3.current || loadingMoreV2.current) {
        return
      }
      if (!isWindowVisible) {
        onComplete?.()
        return
      }
      querySizeRef.current += ALL_TX_DEFAULT_QUERY_SIZE

      runMultiProtocolTransactionFetchMore(
        [
          protocolTransactionFetchMoreConfig<V4TransactionsQuery, V4TransactionsQuery>({
            slot: loadingMoreV4,
            transactions: dataV4?.v4Transactions,
            fetchMore: asApolloTransactionFetchMore<V4TransactionsQuery, V4TransactionsQuery>(fetchMoreV4),
            buildVariables: (cursor) => ({ cursor }),
            updateQuery: (prev, { fetchMoreResult }) => {
              if (!fetchMoreResult) {
                return prev
              }
              return {
                v4Transactions: [
                  ...(prev.v4Transactions ?? []),
                  ...(fetchMoreResult.v4Transactions ?? []),
                ],
              }
            },
          }),
          protocolTransactionFetchMoreConfig<V3TransactionsQuery, V3TransactionsQuery>({
            slot: loadingMoreV3,
            transactions: dataV3?.v3Transactions,
            fetchMore: asApolloTransactionFetchMore<V3TransactionsQuery, V3TransactionsQuery>(fetchMoreV3),
            buildVariables: (cursor) => ({ cursor }),
            updateQuery: (prev, { fetchMoreResult }) => {
              if (!fetchMoreResult) {
                return prev
              }
              return {
                v3Transactions: [
                  ...(prev.v3Transactions ?? []),
                  ...(fetchMoreResult.v3Transactions ?? []),
                ],
              }
            },
          }),
          protocolTransactionFetchMoreConfig<V2TransactionsQuery, V2TransactionsQuery>({
            slot: loadingMoreV2,
            transactions: dataV2?.v2Transactions,
            fetchMore: asApolloTransactionFetchMore<V2TransactionsQuery, V2TransactionsQuery>(fetchMoreV2),
            buildVariables: (cursor) => ({ cursor }),
            updateQuery: (prev, { fetchMoreResult }) => {
              if (!fetchMoreResult) {
                return prev
              }
              return {
                v2Transactions: [
                  ...(prev.v2Transactions ?? []),
                  ...(fetchMoreResult.v2Transactions ?? []),
                ],
              }
            },
          }),
        ],
        onComplete,
      )
    },
    [
      dataV2?.v2Transactions,
      dataV3?.v3Transactions,
      dataV4?.v4Transactions,
      fetchMoreV2,
      fetchMoreV3,
      fetchMoreV4,
      isWindowVisible,
    ],
  )

  const filterTransaction = useCallback(
    (tx: PoolTxFragment | undefined): tx is PoolTxFragment => {
      return !!tx?.type && filter.includes(BETypeToTransactionType[tx.type])
    },
    [filter],
  )

  const transactions: PoolTxFragment[] = useMemo(() => {
    const merged = dedupePoolTransactions(
      [
        ...(dataV4?.v4Transactions ?? []),
        ...(dataV3?.v3Transactions ?? []),
        ...(dataV2?.v2Transactions ?? []),
      ].filter(filterTransaction),
    )

    // Server returns each list sorted; when merging we re-sort by the same field
    const sortField = orderBy ?? PoolTransactionSortableField.Timestamp
    const sortAsc = asc ?? false
    merged.sort((a, b) => {
      let va: number
      let vb: number
      switch (sortField) {
        case PoolTransactionSortableField.UsdValue:
          va = parseFloat(String(a.usdValue?.value ?? 0)) || 0
          vb = parseFloat(String(b.usdValue?.value ?? 0)) || 0
          break
        case PoolTransactionSortableField.Token0Quantity:
          va = Math.abs(parseFloat(String(a.token0Quantity ?? 0)) || 0)
          vb = Math.abs(parseFloat(String(b.token0Quantity ?? 0)) || 0)
          break
        case PoolTransactionSortableField.Token1Quantity:
          va = Math.abs(parseFloat(String(a.token1Quantity ?? 0)) || 0)
          vb = Math.abs(parseFloat(String(b.token1Quantity ?? 0)) || 0)
          break
        case PoolTransactionSortableField.Timestamp:
        default:
          va = a.timestamp ?? 0
          vb = b.timestamp ?? 0
          break
      }
      const diff = va - vb
      return sortAsc ? diff : -diff
    })
    return merged.slice(0, querySizeRef.current)
  }, [dataV2?.v2Transactions, dataV3?.v3Transactions, dataV4?.v4Transactions, filterTransaction, orderBy, asc])

  return useMemo<{
    transactions: PoolTxFragment[]
    loading: boolean
    errorV2?: ApolloError
    errorV3?: ApolloError
    errorV4?: ApolloError
    loadMore: (options: { onComplete?: () => void }) => void
  }>(() => {
    // useIsWindowVisible briefly initializes as false, which skips the GQL transaction query, so the "no data found" state initially flashes
    return {
      transactions,
      loading: loadingV2 || loadingV3 || loadingV4 || !isWindowVisible,
      errorV2,
      errorV3,
      errorV4,
      loadMore,
    }
  }, [transactions, loadingV2, loadingV3, loadingV4, isWindowVisible, errorV2, errorV3, errorV4, loadMore])
}
