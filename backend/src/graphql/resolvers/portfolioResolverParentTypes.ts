import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { LocalPortfolioDataSource, PortfolioTokenBalance } from '../../types/dataSource.types.js'

/**
 * `TokenBalance` 字段 resolver 的运行时 parent：与 `PortfolioTokenBalance` 及 `Portfolio.tokenBalances` 映射结果一致。
 * codegen 的 `Maybe<T>` 为 `T | undefined`，不含 `null`；数据源里 `blockNumber` / `blockTimestamp` 可为 `null`（见 `PortfolioTokenBalance`）。
 */
export type TokenBalanceParent = Omit<
  ResolversParentTypes['TokenBalance'],
  'blockNumber' | 'blockTimestamp'
> & {
  blockNumber?: number | null
  blockTimestamp?: number | null
}

/**
 * `TokenBalance.token` resolver 的 parent：映射时在 `TokenBalanceParent` 上附加 `portfolioData`。
 */
export type TokenBalanceTokenResolverParent = TokenBalanceParent & {
  portfolioData: LocalPortfolioDataSource & { tokenBalances?: PortfolioTokenBalance[] }
  token?: ResolversParentTypes['TokenBalance']['token']
}
