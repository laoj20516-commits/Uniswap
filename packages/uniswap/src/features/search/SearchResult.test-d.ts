import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  HydratedSearchResult,
  PoolSearchResultHydrated,
  PoolSearchResultStored,
  SearchResultType,
  StoredSearchResult,
} from 'uniswap/src/features/search/SearchResult'

// WEB-6283 compile-time contract: stored vs hydrated result boundaries.

type Assert<T extends true> = T
type AssertNotKey<K extends PropertyKey, O> = K extends keyof O
  ? [`ERROR: "${K & string}" must not be on stored pool`]
  : true
type AssertKey<K extends PropertyKey, O> = K extends keyof O
  ? true
  : [`ERROR: missing "${K & string}" on hydrated pool`]

const storedPool: StoredSearchResult = {
  type: SearchResultType.Pool,
  chainId: UniverseChainId.Mainnet,
  poolId: '0xpool',
  protocolVersion: ProtocolVersion.V3,
  feeTier: 3000,
  token0CurrencyId: '1-0xaaa',
  token1CurrencyId: '1-0xbbb',
}

const hydratedPool: PoolSearchResultHydrated = {
  ...storedPool,
  tvlUSD: 1000,
  volume24hUSD: 300,
  liquidityChange24hPercent: 5,
  apr24hPercent: 8,
}

/** Sample rows for local tooling / tests; primary contract is {@link SearchResultWeb6283Contract}. */
export const searchResultWeb6283FixturePair = [storedPool, hydratedPool] as const

/** Intersection of compile-time checks; `true` means all branches satisfied. */
export type SearchResultWeb6283Contract = Assert<
  (typeof searchResultWeb6283FixturePair)[0] extends StoredSearchResult ? true : never
> &
  Assert<(typeof searchResultWeb6283FixturePair)[1] extends HydratedSearchResult ? true : never> &
  Assert<AssertNotKey<'tvlUSD', PoolSearchResultStored>> &
  Assert<AssertNotKey<'apr24hPercent', PoolSearchResultStored>> &
  Assert<AssertKey<'tvlUSD', PoolSearchResultHydrated>> &
  Assert<AssertKey<'apr24hPercent', PoolSearchResultHydrated>>
