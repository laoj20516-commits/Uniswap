import type {
  ExploreRecentTransactionRow,
  PoolDetailsTransactionTableRow,
  TokenDetailsSwapTableRow,
} from 'components/Table/types'
import { webTableTransactionRowLink } from 'components/Table/webTableRowLink'
import type { PoolTxFragment } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  exploreRecentTxRowAnalytics,
  poolDetailsTxRowAnalytics,
  tokenDetailsTxRowAnalytics,
} from 'uniswap/src/features/telemetry/constants/webTable'
import {
  exploreRecentTxRowTestId,
  poolDetailsTxRowTestId,
  tokenDetailsTxRowTestId,
} from 'uniswap/src/test/fixtures/testIDs'

type ExploreRecentTransactionRowsContext = {
  chainId: UniverseChainId
  searchTransactionInput: string
}

/** Explore → Transactions tab: `testId` + row `Trace` for shared `Table`. */
export function mapExploreRecentTransactionRows(
  transactions: PoolTxFragment[],
  context: ExploreRecentTransactionRowsContext,
): ExploreRecentTransactionRow[] {
  return transactions.map((tx, index) => ({
    ...tx,
    link: webTableTransactionRowLink(context.chainId, tx.hash),
    testId: exploreRecentTxRowTestId(tx.hash),
    analytics: exploreRecentTxRowAnalytics({
      hash: tx.hash,
      chain_id: context.chainId,
      transaction_type: tx.type,
      usd_value: tx.usdValue.value,
      account: tx.account,
      token0_symbol: tx.token0.symbol,
      token1_symbol: tx.token1.symbol,
      protocol_version: tx.protocolVersion,
      transaction_list_index: index,
      transaction_list_length: transactions.length,
      search_transaction_input: context.searchTransactionInput,
    }),
  }))
}

type TokenDetailsSwapTableRowContext = {
  chainId: number
  tokenAddress: string
  transactionListIndex: number
  transactionListLength: number
  activeFilterTypes: string[]
}

/** Token details swap table row from a `PoolTxFragment` (same shape as `useTokenTransactions`). */
export function mapTokenDetailsSwapTableRow(
  transaction: PoolTxFragment,
  context: TokenDetailsSwapTableRowContext,
): TokenDetailsSwapTableRow {
  const swapLeg0 = {
    address: transaction.token0.address,
    symbol: transaction.token0.symbol,
    amount: parseFloat(transaction.token0Quantity),
    token: transaction.token0,
  }
  const swapLeg1 = {
    address: transaction.token1.address,
    symbol: transaction.token1.symbol,
    amount: parseFloat(transaction.token1Quantity),
    token: transaction.token1,
  }
  const token0IsBeingSold = parseFloat(transaction.token0Quantity) > 0
  const input = token0IsBeingSold ? swapLeg0 : swapLeg1
  const output = token0IsBeingSold ? swapLeg1 : swapLeg0
  return {
    hash: transaction.hash,
    timestamp: transaction.timestamp,
    input,
    output,
    usdValue: transaction.usdValue.value,
    makerAddress: transaction.account,
    link: webTableTransactionRowLink(context.chainId, transaction.hash),
    testId: tokenDetailsTxRowTestId(transaction.hash),
    analytics: tokenDetailsTxRowAnalytics({
      hash: transaction.hash,
      chain_id: context.chainId,
      token_address: context.tokenAddress,
      usd_value: transaction.usdValue.value,
      maker_address: transaction.account,
      input_symbol: input.symbol,
      output_symbol: output.symbol,
      transaction_list_index: context.transactionListIndex,
      transaction_list_length: context.transactionListLength,
      active_filter_types: context.activeFilterTypes.join(','),
    }),
  }
}

type PoolDetailsTransactionRowContext = {
  chainId: UniverseChainId
  transactionListIndex: number
  transactionListLength: number
}

type PoolDetailsTransactionTableRowCore = Omit<
  PoolDetailsTransactionTableRow,
  'testId' | 'analytics' | 'link'
>

/** PDP pool transactions: attach `link`, `testId`, and row analytics to an existing mapped row. */
export function attachPoolDetailsTransactionRowWebFields(
  row: PoolDetailsTransactionTableRowCore,
  context: PoolDetailsTransactionRowContext,
): PoolDetailsTransactionTableRow {
  return {
    ...row,
    link: webTableTransactionRowLink(context.chainId, row.transaction),
    testId: poolDetailsTxRowTestId(row.transaction),
    analytics: poolDetailsTxRowAnalytics({
      chain_id: context.chainId,
      transaction_hash: row.transaction,
      transaction_type: row.type,
      usd_value: row.amountUSD,
      maker: row.maker,
      token0_symbol: row.pool.token0.symbol,
      token1_symbol: row.pool.token1.symbol,
      transaction_list_index: context.transactionListIndex,
      transaction_list_length: context.transactionListLength,
    }),
  }
}
