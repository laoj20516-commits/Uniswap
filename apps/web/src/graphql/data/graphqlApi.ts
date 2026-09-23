/**
 * Namespace shim for upstream `@universe/api` GraphQLApi usage in Liquidity charts.
 * Const object + separate type exports (TS does not allow `export { X }` inside a namespace).
 */
import {
  Chain as ChainEnum,
  HistoryDuration as HistoryDurationEnum,
  type TimestampedPoolPrice as TimestampedPoolPriceType,
  useAllV3TicksQuery,
  useAllV4TicksQuery,
  usePoolPriceHistoryQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

export const GraphQLApi = {
  Chain: ChainEnum,
  HistoryDuration: HistoryDurationEnum,
  useAllV3TicksQuery,
  useAllV4TicksQuery,
  usePoolPriceHistoryQuery,
} as const

// eslint-disable-next-line @typescript-eslint/no-namespace -- matches upstream GraphQLApi namespace type usage
export namespace GraphQLApi {
  export type Chain = ChainEnum
  export type HistoryDuration = HistoryDurationEnum
  export type TimestampedPoolPrice = TimestampedPoolPriceType
}
