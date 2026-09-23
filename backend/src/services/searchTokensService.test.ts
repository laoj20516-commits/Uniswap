import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'
import type { Amount, LocalTokenDataSource } from '../types/dataSource.types.js'
import { Chain } from '../types/chain.js'
import { TokenStandard } from '../types/graphql.js'

jest.mock('../graphql/services/localDataService.js', () => ({
  getLocalTokens: jest.fn(),
}))

import { getLocalTokens } from '../graphql/services/localDataService.js'
import { getSearchTokens } from './searchTokensService.js'

const mockGetLocalTokens = jest.mocked(getLocalTokens)

function amount(value: number, id = 'amount'): Amount {
  return { id, value }
}

function token(
  overrides: Partial<LocalTokenDataSource> & Pick<LocalTokenDataSource, 'chainId' | 'symbol'>,
): LocalTokenDataSource {
  return {
    address: overrides.address ?? '0x0000000000000000000000000000000000000001',
    name: overrides.name ?? overrides.symbol,
    decimals: 18,
    chain: Chain.Ethereum,
    ...overrides,
  }
}

describe('searchTokensService', () => {
  beforeEach(() => {
    mockGetLocalTokens.mockReturnValue([
      token({ chainId: 1, symbol: 'ETH', market: { totalValueLocked: amount(100, 'tvl-eth') } }),
      token({ chainId: 1, symbol: 'WETH', market: { totalValueLocked: amount(50, 'tvl-weth') } }),
      token({ chainId: 1, symbol: 'USDC', market: { totalValueLocked: amount(200, 'tvl-usdc') } }),
      token({ chainId: 1, symbol: 'BTC', name: 'Wrapped BTC', market: { totalValueLocked: amount(10, 'tvl-btc') } }),
    ])
  })

  it('should return eth matches ordered by relevance without scanning into a full sort buffer', async () => {
    const response = await getSearchTokens(
      { searchQuery: 'eth', page: 1, size: 10 },
      {
        enableCache: false,
        sortByRelevance: true,
        maxResults: 2,
        filterTestnets: true,
        minSearchQueryLength: 1,
        defaultPageSize: 10,
        maxPageSize: 50,
        defaultPage: 1,
        cacheTTL: 0,
        enableValidation: false,
        enableDetailedLogging: false,
        maxSearchQueryLength: 100,
        enableFuzzyMatching: true,
      },
    )

    expect(response.tokens?.map((t) => t.symbol)).toEqual(['ETH', 'WETH'])
  })

  it('should index native token rows with schema id NATIVE and lookup address', async () => {
    mockGetLocalTokens.mockReturnValue([
      {
        id: `${Chain.Ethereum}:NATIVE`,
        chain: Chain.Ethereum,
        chainId: 1,
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
        standard: TokenStandard.Native,
      } as LocalTokenDataSource,
    ])

    const response = await getSearchTokens(
      { searchQuery: 'eth', page: 1, size: 10 },
      {
        enableCache: false,
        sortByRelevance: true,
        maxResults: 10,
        filterTestnets: true,
        minSearchQueryLength: 1,
        defaultPageSize: 10,
        maxPageSize: 50,
        defaultPage: 1,
        cacheTTL: 0,
        enableValidation: false,
        enableDetailedLogging: false,
        maxSearchQueryLength: 100,
        enableFuzzyMatching: true,
      },
    )

    expect(response.tokens?.length).toBeGreaterThan(0)
    expect(response.tokens?.[0]?.symbol).toBe('ETH')
    expect(response.tokens?.[0]?.address).toBe(DEFAULT_NATIVE_ADDRESS.toLowerCase())
  })

  it('should cap top-K collection to the requested page window', async () => {
    mockGetLocalTokens.mockReturnValue(
      Array.from({ length: 120 }, (_, i) =>
        token({
          chainId: 1,
          symbol: `UNI${i}`,
          name: `Uniswap clone ${i}`,
          market: { totalValueLocked: amount(120 - i, `tvl-uni${i}`) },
        }),
      ),
    )

    const response = await getSearchTokens(
      { searchQuery: 'uni', page: 1, size: 10 },
      {
        enableCache: false,
        sortByRelevance: true,
        maxResults: 1000,
        filterTestnets: true,
        minSearchQueryLength: 1,
        defaultPageSize: 10,
        maxPageSize: 50,
        defaultPage: 1,
        cacheTTL: 0,
        enableValidation: false,
        enableDetailedLogging: false,
        maxSearchQueryLength: 100,
        enableFuzzyMatching: true,
      },
    )

    expect(response.tokens).toHaveLength(10)
    expect(response.tokens?.[0]?.symbol).toBe('UNI0')
  })
})
