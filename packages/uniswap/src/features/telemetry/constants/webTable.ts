import { InterfaceElementName } from '@uniswap/analytics-events'
import type { ElementNameType } from 'uniswap/src/features/telemetry/constants/trace'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Element names for shared web `components/Table` row `Trace` logging. */
export const WebTableElementName = {
  ExploreTokensRow: InterfaceElementName.TOKENS_TABLE_ROW,
  ExplorePoolsRow: InterfaceElementName.POOLS_TABLE_ROW,
  ExploreRecentTxRow: TestID.ExploreRecentTxRow as ElementNameType,
  TokenDetailsTxRow: TestID.TokenDetailsTxRow as ElementNameType,
  PoolDetailsTxRow: TestID.PoolDetailsTxRow as ElementNameType,
} as const satisfies Record<string, ElementNameType>

export type WebTableElementNameType = (typeof WebTableElementName)[keyof typeof WebTableElementName]

/** Explore page tab switches (`pages/Explore`). */
export const WebTableExploreTabElementName = {
  Tokens: InterfaceElementName.EXPLORE_TOKENS_TAB,
  Pools: InterfaceElementName.EXPLORE_POOLS_TAB,
  Transactions: InterfaceElementName.EXPLORE_TRANSACTIONS_TAB,
} as const satisfies Record<string, InterfaceElementName>

export type WebTableExploreTabElementNameType =
  (typeof WebTableExploreTabElementName)[keyof typeof WebTableExploreTabElementName]

/** Explore search surfaces tied to table data. */
export const WebTableExploreInputElementName = {
  SearchInput: InterfaceElementName.EXPLORE_SEARCH_INPUT,
} as const satisfies Record<string, InterfaceElementName>

/** Properties merged into `Trace` on `Table` row press (see `Table/index.tsx`). */
export type WebTableAnalyticsProperties = Record<
  string,
  string | number | boolean | null | undefined
>

export interface WebTableRowAnalytics {
  elementName: ElementNameType
  properties: WebTableAnalyticsProperties
}

export type ExploreTokensTableRowAnalyticsProperties = {
  chain_id?: number
  token_address: string
  token_symbol?: string
  token_list_index: number
  token_list_rank: number
  token_list_length: number
  time_frame: string
  search_token_address_input: string
}

export type ExplorePoolsTableRowAnalyticsProperties = {
  chain_id?: number
  pool_address?: string
  token0_address?: string
  token0_symbol?: string
  token1_address?: string
  token1_symbol?: string
  pool_list_index: number
  pool_list_rank: number
  pool_list_length: number
  search_pool_input: string
}

/** Mirrors `ActivityRow` transaction fields + explore list context. */
export type ExploreRecentTxRowAnalyticsProperties = {
  hash: string
  chain_id: number
  transaction_type: string
  usd_value?: number
  account?: string
  token0_symbol?: string
  token1_symbol?: string
  protocol_version?: string
  transaction_list_index: number
  transaction_list_length: number
  search_transaction_input: string
}

export type TokenDetailsTxRowAnalyticsProperties = {
  hash: string
  chain_id: number
  token_address: string
  usd_value: number
  maker_address: string
  input_symbol?: string
  output_symbol?: string
  transaction_list_index: number
  transaction_list_length: number
  active_filter_types: string
}

export type PoolDetailsTxRowAnalyticsProperties = {
  chain_id: number
  transaction_hash: string
  transaction_type: string
  usd_value: number
  maker: string
  token0_symbol: string
  token1_symbol: string
  transaction_list_index: number
  transaction_list_length: number
}

export function exploreTokensTableRowAnalytics(
  properties: ExploreTokensTableRowAnalyticsProperties,
): WebTableRowAnalytics {
  return {
    elementName: WebTableElementName.ExploreTokensRow,
    properties,
  }
}

export function explorePoolsTableRowAnalytics(
  properties: ExplorePoolsTableRowAnalyticsProperties,
): WebTableRowAnalytics {
  return {
    elementName: WebTableElementName.ExplorePoolsRow,
    properties,
  }
}

export function exploreRecentTxRowAnalytics(
  properties: ExploreRecentTxRowAnalyticsProperties,
): WebTableRowAnalytics {
  return {
    elementName: WebTableElementName.ExploreRecentTxRow,
    properties,
  }
}

export function tokenDetailsTxRowAnalytics(
  properties: TokenDetailsTxRowAnalyticsProperties,
): WebTableRowAnalytics {
  return {
    elementName: WebTableElementName.TokenDetailsTxRow,
    properties,
  }
}

export function poolDetailsTxRowAnalytics(
  properties: PoolDetailsTxRowAnalyticsProperties,
): WebTableRowAnalytics {
  return {
    elementName: WebTableElementName.PoolDetailsTxRow,
    properties,
  }
}

/** All row-level element names emitted by shared `Table` today. */
export const WEB_TABLE_ROW_ANALYTICS_ELEMENT_NAMES = [
  WebTableElementName.ExploreTokensRow,
  WebTableElementName.ExplorePoolsRow,
  WebTableElementName.ExploreRecentTxRow,
  WebTableElementName.TokenDetailsTxRow,
  WebTableElementName.PoolDetailsTxRow,
] as const
