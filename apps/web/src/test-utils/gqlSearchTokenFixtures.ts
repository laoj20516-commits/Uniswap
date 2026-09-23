/**
 * Typed GraphQL search-token fixtures (`GqlSearchToken` / `SearchTokensWebQuery`).
 *
 * @module test-utils/gqlSearchTokenFixtures
 */
import type { GqlSearchToken } from 'graphql/data/SearchTokens'
import {
  Chain,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

const ONE_PX_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export function createGqlSearchToken(options: {
  id: string
  chain: Chain
  address?: string
  decimals?: number
  symbol?: string
  name?: string
  standard?: TokenStandard
  logoUrl?: string
}): GqlSearchToken {
  return {
    __typename: 'Token',
    id: options.id,
    chain: options.chain,
    address: options.address,
    decimals: options.decimals,
    symbol: options.symbol,
    name: options.name,
    standard: options.standard ?? TokenStandard.Erc20,
    project: {
      __typename: 'TokenProject',
      id: `${options.id}-project`,
      name: options.name,
      logo: options.logoUrl
        ? {
            __typename: 'Image',
            id: `${options.id}-logo`,
            url: options.logoUrl,
          }
        : undefined,
    },
  }
}

export function createUsdcMainnetGqlSearchToken(logoUrl: string = ONE_PX_PNG_DATA_URI): GqlSearchToken {
  const address = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
  return createGqlSearchToken({
    id: `ethereum_${address.toLowerCase()}`,
    chain: Chain.Ethereum,
    address,
    decimals: 6,
    symbol: 'USDC',
    name: 'USD Coin',
    standard: TokenStandard.Erc20,
    logoUrl,
  })
}

export function createUsdcArbitrumGqlSearchToken(logoUrl: string = ONE_PX_PNG_DATA_URI): GqlSearchToken {
  const address = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831'
  return createGqlSearchToken({
    id: `arbitrum_${address.toLowerCase()}`,
    chain: Chain.Arbitrum,
    address,
    decimals: 6,
    symbol: 'USDC',
    name: 'USD Coin',
    standard: TokenStandard.Erc20,
    logoUrl,
  })
}
