/**
 * Typed Apollo doubles for Landing page GraphQL hooks (`TokenPromo`, `CollectionPromo`).
 *
 * @module test-utils/landingGraphqlQueryTestDoubles
 */
import type {
  CollectionPromoQuery,
  CollectionPromoQueryVariables,
  TokenPromoQuery,
  TokenPromoQueryVariables,
  useCollectionPromoQuery,
  useTokenPromoQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  createMockApolloQuerySuccess,
  createMockApolloQueryWithoutData,
} from 'test-utils/apolloQueryTestDoubles'

export type MockCollectionPromoQueryResult = ReturnType<typeof useCollectionPromoQuery>
export type MockTokenPromoQueryResult = ReturnType<typeof useTokenPromoQuery>

/** Production + Jest nock: `CollectionPromo` with no matching collections (`edges: []`). */
export function createMockCollectionPromoQueryEmptyEdges(): MockCollectionPromoQueryResult {
  const data: CollectionPromoQuery = {
    __typename: 'Query',
    nftCollections: {
      __typename: 'NftCollectionConnection',
      edges: [],
    },
  }

  return createMockApolloQuerySuccess<CollectionPromoQuery, CollectionPromoQueryVariables>(data)
}

export function createMockCollectionPromoQueryNoData(): MockCollectionPromoQueryResult {
  return createMockApolloQueryWithoutData<CollectionPromoQuery, CollectionPromoQueryVariables>()
}

export function createMockTokenPromoQueryNoData(): MockTokenPromoQueryResult {
  return createMockApolloQueryWithoutData<TokenPromoQuery, TokenPromoQueryVariables>()
}

/** `TokenPromo` response where `token.market` is absent (Ticker treats percent change as 0). */
export function createMockTokenPromoQueryWithoutMarket(): MockTokenPromoQueryResult {
  const data: TokenPromoQuery = {
    __typename: 'Query',
    token: {
      __typename: 'Token',
      id: 'jest-token-promo-no-market',
      address: undefined,
      chain: Chain.Ethereum,
    },
  }

  return createMockApolloQuerySuccess<TokenPromoQuery, TokenPromoQueryVariables>(data)
}

/** `TokenPromo` with market price + percent change (WebappCard / Ticker rows). */
export function createMockTokenPromoQueryWithMarket(options: {
  chain: Chain
  address?: string
  price: number
  pricePercentChange: number
}): MockTokenPromoQueryResult {
  const data: TokenPromoQuery = {
    __typename: 'Query',
    token: {
      __typename: 'Token',
      id: `jest-token-promo-${options.chain}-${options.address ?? 'native'}`,
      address: options.address,
      chain: options.chain,
      market: {
        __typename: 'TokenMarket',
        id: `jest-token-market-${options.chain}`,
        price: {
          __typename: 'Amount',
          id: `jest-token-price-${options.chain}`,
          value: options.price,
        },
        pricePercentChange: {
          __typename: 'Amount',
          id: `jest-token-pct-${options.chain}`,
          value: options.pricePercentChange,
        },
      },
    },
  }

  return createMockApolloQuerySuccess<TokenPromoQuery, TokenPromoQueryVariables>(data)
}
