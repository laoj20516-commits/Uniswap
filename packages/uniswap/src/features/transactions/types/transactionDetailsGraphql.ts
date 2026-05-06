import type { TransactionListQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** Type of one element from TransactionList.portfolios[0].assetActivities (what codegen returns; may be null/undefined). */
export type TransactionListQueryActivityItem = NonNullable<
  NonNullable<NonNullable<TransactionListQuery['portfolios']>[0]>['assetActivities']
>[number]

/** Single asset activity, always defined. Use when a value is guaranteed (e.g. after filter). */
export type TransactionListQueryResponse = NonNullable<TransactionListQueryActivityItem>
