import { SearchTokensRequest, SearchType } from '@uniswap/client-search/dist/search/v1/api_pb'

import { poolsUnaryFixtureBasename } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureHash'
import { searchFixtureBasenameSearchTokens } from 'uniswap/src/data/rest/fixtures/connectRestSearchFixtureWire'

describe('connectRestSearchFixtureWire', () => {
  it('should return null when input is undefined', () => {
    expect(searchFixtureBasenameSearchTokens(undefined)).toBeNull()
  })

  it('should return null when searchQuery is missing or blank', () => {
    expect(searchFixtureBasenameSearchTokens({ chainIds: [1], page: 1, size: 20 })).toBeNull()
    expect(searchFixtureBasenameSearchTokens({ searchQuery: '', chainIds: [1] })).toBeNull()
    expect(searchFixtureBasenameSearchTokens({ searchQuery: '   ', chainIds: [1] })).toBeNull()
  })

  it('should match poolsUnaryFixtureBasename on canonical wire from fromJson/toJson', () => {
    const input = {
      searchQuery: 'eth',
      chainIds: [1],
      searchType: SearchType.TOKEN,
      page: 1,
      size: 20,
    }
    const wire = SearchTokensRequest.fromJson(input).toJson() as Record<string, unknown>
    expect(searchFixtureBasenameSearchTokens(input)).toBe(
      poolsUnaryFixtureBasename('SearchTokens', wire),
    )
  })

  it('should be stable for equivalent camelCase vs wire-shaped JSON', () => {
    const a = searchFixtureBasenameSearchTokens({
      searchQuery: 'usdc',
      chainIds: [1],
      page: 0,
      size: 10,
    })
    const b = searchFixtureBasenameSearchTokens(
      SearchTokensRequest.fromJson({
        searchQuery: 'usdc',
        chainIds: [1],
        page: 0,
        size: 10,
      }),
    )
    expect(a).toBe(b)
    expect(a).toMatch(/^SearchTokens\.[0-9a-f]{16}\.json$/)
  })
})
