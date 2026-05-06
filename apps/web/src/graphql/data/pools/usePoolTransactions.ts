import { ApolloError } from '@apollo/client'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { useCallback, useMemo, useRef } from 'react'
import { WRAPPED_NATIVE_CURRENCY } from 'uniswap/src/constants/tokens'
import {
  PoolTransactionSortableField,
  PoolTransactionType,
  ProtocolVersion,
  Token,
  V2PairTransactionsQuery,
  V3PoolTransactionsQuery,
  V4PoolTransactionsQuery,
  useV2PairTransactionsQuery,
  useV3PoolTransactionsQuery,
  useV4PoolTransactionsQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

export { PoolTransactionSortableField }
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { OrderDirection } from 'graphql/data/util'

/** UI 层排序字段，按表格列顺序：Time → Fiat Value → Token0 → Token1 */
export enum PoolTxSortField {
  Timestamp = 'TIMESTAMP',
  UsdValue = 'USD_VALUE',
  Token0Quantity = 'TOKEN0_QUANTITY',
  Token1Quantity = 'TOKEN1_QUANTITY',
}

/** 将 UI 的 PoolTxSortField 转为 GraphQL 的 PoolTransactionSortableField */
function toGraphQLOrderBy(field: PoolTxSortField): PoolTransactionSortableField {
  const map: Record<PoolTxSortField, PoolTransactionSortableField> = {
    [PoolTxSortField.Timestamp]: PoolTransactionSortableField.Timestamp,
    [PoolTxSortField.UsdValue]: PoolTransactionSortableField.UsdValue,
    [PoolTxSortField.Token0Quantity]: PoolTransactionSortableField.Token0Quantity,
    [PoolTxSortField.Token1Quantity]: PoolTransactionSortableField.Token1Quantity,
  }
  return map[field]
}

export enum PoolTableTransactionType {
  BUY = 'Buy',
  SELL = 'Sell',
  REMOVE = 'Remove',
  ADD = 'Add',
}

export type PoolTxTableSortState = {
  sortBy: PoolTxSortField
  sortDirection: OrderDirection
}

export const DEFAULT_POOL_TX_SORT_STATE: PoolTxTableSortState = {
  sortBy: PoolTxSortField.Timestamp,
  sortDirection: OrderDirection.Desc,
}

/** Encode keyset cursor for pool transaction pagination (orderBy !== TIMESTAMP or asc) */
function encodePoolTxCursor(
  orderBy: string,
  sortValue: number,
  timestamp: number,
  id: string
): string {
  const payload = JSON.stringify({ o: orderBy, sv: sortValue, t: timestamp, i: id })
  const base64 = typeof btoa !== 'undefined' ? btoa(unescape(encodeURIComponent(payload))) : Buffer.from(payload, 'utf-8').toString('base64')
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function getSortValue(
  tx: { usdValue?: { value?: unknown }; token0Quantity?: string; token1Quantity?: string; timestamp?: number },
  orderBy: PoolTxSortField | PoolTransactionSortableField
): number {
  switch (orderBy) {
    case PoolTxSortField.UsdValue:
    case PoolTransactionSortableField.UsdValue:
      return parseFloat(String(tx.usdValue?.value ?? 0)) || 0
    case PoolTxSortField.Token0Quantity:
    case PoolTransactionSortableField.Token0Quantity:
      return Math.abs(parseFloat(String(tx.token0Quantity ?? 0)) || 0)
    case PoolTxSortField.Token1Quantity:
    case PoolTransactionSortableField.Token1Quantity:
      return Math.abs(parseFloat(String(tx.token1Quantity ?? 0)) || 0)
    case PoolTxSortField.Timestamp:
    case PoolTransactionSortableField.Timestamp:
    default:
      return Number(tx.timestamp ?? 0)
  }
}

export interface PoolTableTransaction {
  timestamp: number
  transaction: string
  pool: {
    token0: {
      id: string | null
      symbol: string
    }
    token1: {
      id: string | null
      symbol: string
    }
  }
  maker: string
  amount0: number
  amount1: number
  amountUSD: number
  type: PoolTableTransactionType
}

const PoolTransactionDefaultQuerySize = 25

/**
 * Same routing-key shapes as {@link usePoolData}: V4 routes use `0x` + 64 hex (bytes32 pool id);
 * V2/V3 use `0x` + 40 hex (20-byte address).
 */
function normalizePoolRouteKey(raw: string): string {
  return raw.trim().toLowerCase()
}

function isLikelyV4PoolId(key: string): boolean {
  return key.startsWith('0x') && key.length === 66
}

function isLikelyV2OrV3PoolAddress(key: string): boolean {
  return /^0x[a-f0-9]{40}$/.test(key)
}

export function usePoolTransactions(
  address: string,
  chainId?: UniverseChainId,
  filter: PoolTableTransactionType[] = [
    PoolTableTransactionType.BUY,
    PoolTableTransactionType.SELL,
    PoolTableTransactionType.REMOVE,
    PoolTableTransactionType.ADD,
  ],
  token0?: Token,
  /** When omitted (e.g. PDP before `usePoolData` resolves), V2/V3 `address: EthereumAddress!` queries are not sent; V4 can still run if `address` looks like a pool id (`0x` + 64 hex). */
  protocolVersion?: ProtocolVersion,
  first = PoolTransactionDefaultQuerySize,
  sortState: PoolTxTableSortState = DEFAULT_POOL_TX_SORT_STATE,
  /** When `true`, pool transaction GraphQL queries are skipped (e.g. PDP table not yet in view). */
  skipPoolTransactionsQuery = false,
): {
  transactions: PoolTableTransaction[]
  loading: boolean
  loadMore: (options: { onComplete?: () => void }) => void
  error?: ApolloError
} {
  const { defaultChainId } = useEnabledChains()
  const chain = toGraphQLChain(chainId ?? defaultChainId)
  const orderBy = toGraphQLOrderBy(sortState.sortBy ?? PoolTxSortField.Timestamp)
  const asc = sortState.sortDirection === OrderDirection.Asc
  const baseVariables = { first, chain, orderBy, asc }

  const normalizedAddress = normalizePoolRouteKey(address)
  const runV4 =
    isLikelyV4PoolId(normalizedAddress) &&
    (protocolVersion === ProtocolVersion.V4 || protocolVersion === undefined)
  const runV3 =
    protocolVersion === ProtocolVersion.V3 && isLikelyV2OrV3PoolAddress(normalizedAddress)
  const runV2 =
    protocolVersion === ProtocolVersion.V2 && isLikelyV2OrV3PoolAddress(normalizedAddress)

  const {
    loading: loadingV4,
    error: errorV4,
    data: dataV4,
    fetchMore: fetchMoreV4,
  } = useV4PoolTransactionsQuery({
    variables: {
      ...baseVariables,
      poolId: address,
    },
    skip: skipPoolTransactionsQuery || !runV4,
  })
  const {
    loading: loadingV3,
    error: errorV3,
    data: dataV3,
    fetchMore: fetchMoreV3,
  } = useV3PoolTransactionsQuery({
    variables: {
      ...baseVariables,
      address,
    },
    skip: skipPoolTransactionsQuery || !runV3,
  })
  const {
    loading: loadingV2,
    error: errorV2,
    data: dataV2,
    fetchMore: fetchMoreV2,
  } = useV2PairTransactionsQuery({
    variables: {
      ...baseVariables,
      address,
    },
    // Align with V3: `chain` already uses `defaultChainId` when `chainId` is omitted.
    skip: skipPoolTransactionsQuery || !runV2,
  })
  const loadingMore = useRef(false)
  const { transactions, loading, fetchMore, error } = runV4
    ? {
        transactions: dataV4?.v4Pool?.transactions,
        loading: loadingV4,
        fetchMore: fetchMoreV4,
        error: errorV4,
      }
    : runV3
      ? {
          transactions: dataV3?.v3Pool?.transactions,
          loading: loadingV3,
          fetchMore: fetchMoreV3,
          error: errorV3,
        }
      : runV2
        ? {
            transactions: dataV2?.v2Pair?.transactions,
            loading: loadingV2,
            fetchMore: fetchMoreV2,
            error: errorV2,
          }
        : {
            transactions: undefined,
            loading: false,
            fetchMore: async () => {},
            error: undefined,
          }

  const loadMore = useCallback(
    ({ onComplete }: { onComplete?: () => void }) => {
      if (skipPoolTransactionsQuery) {
        onComplete?.()
        return
      }
      if (!runV4 && !runV3 && !runV2) {
        onComplete?.()
        return
      }
      if (loadingMore.current) {
        return
      }
      const lastTx = transactions?.[transactions.length - 1]
      if (!lastTx) {
        onComplete?.()
        return
      }
      loadingMore.current = true
      const useTimestampCursor = sortState.sortBy === PoolTxSortField.Timestamp && sortState.sortDirection === OrderDirection.Desc
      const cursor = useTimestampCursor ? (lastTx.timestamp as number) : undefined
      const after = !useTimestampCursor
        ? encodePoolTxCursor(
            sortState.sortBy,
            getSortValue(lastTx, sortState.sortBy),
            lastTx.timestamp,
            lastTx.hash ?? (lastTx as { id?: string }).id ?? ''
          )
        : undefined
      fetchMore({
        variables: {
          cursor,
          after,
        },
        updateQuery: (prev, { fetchMoreResult }: { fetchMoreResult: V4PoolTransactionsQuery | V3PoolTransactionsQuery | V2PairTransactionsQuery }) => {
          if (!fetchMoreResult) {
            loadingMore.current = false
            return prev
          }
          onComplete?.()
          const mergedData = runV4
            ? {
                v4Pool: {
                  ...((fetchMoreResult as V4PoolTransactionsQuery).v4Pool ?? { id: '', transactions: [] }),
                  transactions: [
                    ...((prev as V4PoolTransactionsQuery).v4Pool?.transactions ?? []),
                    ...((fetchMoreResult as V4PoolTransactionsQuery).v4Pool?.transactions ?? []),
                  ],
                },
              }
            : runV3
              ? {
                  v3Pool: {
                    ...((fetchMoreResult as V3PoolTransactionsQuery).v3Pool ?? { id: '', transactions: [] }),
                    transactions: [
                      ...((prev as V3PoolTransactionsQuery).v3Pool?.transactions ?? []),
                      ...((fetchMoreResult as V3PoolTransactionsQuery).v3Pool?.transactions ?? []),
                    ],
                  },
                }
              : {
                  v2Pair: {
                    ...((fetchMoreResult as V2PairTransactionsQuery).v2Pair ?? { id: '', transactions: [] }),
                    transactions: [
                      ...((prev as V2PairTransactionsQuery).v2Pair?.transactions ?? []),
                      ...((fetchMoreResult as V2PairTransactionsQuery).v2Pair?.transactions ?? []),
                    ],
                  },
                }
          loadingMore.current = false
          return mergedData
        },
      })
    },
    [skipPoolTransactionsQuery, fetchMore, transactions, runV4, runV3, runV2, sortState],
  )

  const filteredTransactions = useMemo(() => {
    return (transactions ?? [])
      ?.map((tx) => {
        if (!tx) {
          return undefined
        }
        const tokenIn = parseFloat(tx.token0Quantity) > 0 ? tx.token0 : tx.token1
        const token0Address =
          token0?.address === NATIVE_CHAIN_ID
            ? WRAPPED_NATIVE_CURRENCY[chainId ?? UniverseChainId.Mainnet]?.address
            : token0?.address
        const isSell = tokenIn?.address?.toLowerCase() === token0Address?.toLowerCase()
        const type =
          tx.type === PoolTransactionType.Swap
            ? isSell
              ? PoolTableTransactionType.SELL
              : PoolTableTransactionType.BUY
            : tx.type === PoolTransactionType.Remove
            ? PoolTableTransactionType.REMOVE
            : PoolTableTransactionType.ADD
        if (!filter.includes(type)) {
          return undefined
        }
        return {
          timestamp: tx.timestamp,
          transaction: tx.hash,
          pool: {
            token0: {
              id: tx.token0.address ?? null,
              symbol: tx.token0.symbol ?? '',
            },
            token1: {
              id: tx.token1.address ?? null,
              symbol: tx.token1.symbol ?? '',
            },
          },
          maker: tx.account,
          amount0: parseFloat(tx.token0Quantity),
          amount1: parseFloat(tx.token1Quantity),
          amountUSD: tx.usdValue.value,
          type,
        }
      })
      .filter(
        (value: PoolTableTransaction | undefined): value is PoolTableTransaction =>
          value !== undefined,
      )
  }, [transactions, token0?.address, chainId, filter])

  return useMemo<{
    transactions: PoolTableTransaction[]
    loading: boolean
    loadMore: (options: { onComplete?: () => void }) => void
    error?: ApolloError
  }>(() => {
    return {
      transactions: filteredTransactions.filter((tx): tx is PoolTableTransaction => tx !== undefined),
      loading,
      loadMore,
      error: error as unknown as ApolloError | undefined,
    }
  }, [filteredTransactions, loading, loadMore, error])
}
