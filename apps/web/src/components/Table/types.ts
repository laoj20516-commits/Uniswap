import type { Cell, ColumnDef, RowData } from '@tanstack/react-table'
import type { Percent } from '@uniswap/sdk-core'
import type { ReactElement } from 'react'
import type { LinkProps } from 'react-router-dom'
import type {
  PoolTxFragment,
  Token as GQLToken,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import type { WebTableRowAnalytics } from 'uniswap/src/features/telemetry/constants/webTable'

/** Optional routing / telemetry fields for shared `Table` rows. */
export interface WebTableRowFields {
  link?: string
  linkState?: LinkProps['state']
  testId?: string
  analytics?: WebTableRowAnalytics
}

/** Minimum row shape for `components/Table` (`RowData` + optional web fields). */
export type WebTableRowData = RowData & WebTableRowFields

/** TanStack cell for heterogeneous column value types (library default `unknown`). */
export type WebTableCell<TData extends WebTableRowData = WebTableRowData> = Cell<TData, unknown>

/** Column definitions used inside shared `Table` after widening accessor value types to `unknown`. */
export type WebTableColumnDef<TData extends WebTableRowData = WebTableRowData> = ColumnDef<
  TData,
  unknown
>

/** Explore → Tokens tab (`TokenTable`). */
export interface TokenExploreTableRow extends WebTableRowData {
  index: number
  tokenDescription: ReactElement
  price: number
  percentChange1hr: ReactElement
  percentChange1d: ReactElement
  fdv: number
  volume: number
  sparkline: ReactElement
  link: string
  linkState: { preloadedLogoSrc?: string }
}

/** Explore → Pools tab (`PoolTable`). */
export interface PoolExploreTableRow extends WebTableRowData {
  index: number
  poolDescription: ReactElement
  tvl: number
  apr: Percent
  volume24h: number
  volume30d: number
  volOverTvl?: number
  link: string
  protocolVersion?: string
  feeTier?: number
  rewardApr?: number
  token0CurrencyId?: string
  token1CurrencyId?: string
}

/** Token details page swap history table. */
export interface TokenDetailsSwapTableRow extends WebTableRowData {
  link: string
  hash: string
  timestamp: number
  input: {
    address?: string
    symbol?: string
    amount: number
    token: GQLToken
  }
  output: {
    address?: string
    symbol?: string
    amount: number
    token: GQLToken
  }
  usdValue: number
  makerAddress: string
}

/** Explore → Transactions tab (`PoolTx` fragment rows + web fields). */
export type ExploreRecentTransactionRow = PoolTxFragment &
  WebTableRowData & {
    link: string
  }

/** PDP pool transactions table row type filter. */
export enum PoolTableTransactionType {
  BUY = 'Buy',
  SELL = 'Sell',
  REMOVE = 'Remove',
  ADD = 'Add',
}

/** Pool details page (`PoolDetailsTransactionsTable`) rows. */
export interface PoolDetailsTransactionTableRow extends WebTableRowData {
  link: string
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
