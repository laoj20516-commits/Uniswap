import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { slimPersistedSearchHistoryResults } from 'uniswap/src/features/search/slimPersistedSearchHistory'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'

describe('slimPersistedSearchHistoryResults', () => {
  it('should return [] for non-array input', () => {
    expect(slimPersistedSearchHistoryResults(undefined)).toEqual([])
    expect(slimPersistedSearchHistoryResults(null)).toEqual([])
    expect(slimPersistedSearchHistoryResults({})).toEqual([])
  })

  it('should drop invalid entries and slim valid ones', () => {
    const out = slimPersistedSearchHistoryResults([
      null,
      { type: 999 },
      {
        type: SearchResultType.Token,
        chainId: UniverseChainId.Mainnet,
        address: '0x0000000000000000000000000000000000000002',
        symbol: 'X',
        name: 'X',
      },
      {
        type: SearchResultType.Pool,
        chainId: UniverseChainId.Mainnet,
        poolId: '0xp',
        protocolVersion: ProtocolVersion.V3,
        feeTier: 3000,
        token0CurrencyId: '1-0xa',
        token1CurrencyId: '1-0xb',
        extra: 'noise',
      },
    ])
    expect(out).toHaveLength(2)
    const tokenEntry = out[0]
    const poolEntry = out[1]
    expect(tokenEntry).toBeDefined()
    expect(poolEntry).toBeDefined()
    expect(tokenEntry).toMatchObject({
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000002',
    })
    expect(tokenEntry).not.toHaveProperty('symbol')
    expect(tokenEntry?.searchId).toBeDefined()
    expect(poolEntry).toMatchObject({
      type: SearchResultType.Pool,
      poolId: '0xp',
    })
    expect(poolEntry).not.toHaveProperty('extra')
  })

  it('should dedupe by searchId', () => {
    const dup = {
      type: SearchResultType.WalletByAddress,
      address: '0x0000000000000000000000000000000000000003',
      ensName: 'n1',
    }
    const out = slimPersistedSearchHistoryResults([dup, { ...dup, ensName: 'n2' }])
    expect(out).toHaveLength(1)
    expect(out[0]).not.toHaveProperty('ensName')
  })
})
