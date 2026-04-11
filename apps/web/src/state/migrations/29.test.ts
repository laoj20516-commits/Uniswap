import { createMigrate } from 'redux-persist'
import { migration29 } from 'state/migrations/29'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'

const previousState = {
  _persist: { version: 28, rehydrated: true },
  searchHistory: {
    results: [
      {
        type: SearchResultType.Token,
        chainId: UniverseChainId.Mainnet,
        address: '0x0000000000000000000000000000000000000001',
        symbol: 'FAT',
        name: 'Fat Token',
        searchId: 'old',
      },
      {
        type: SearchResultType.ENSAddress,
        address: '0x0000000000000000000000000000000000000abc',
        ensName: 'vitalik.eth',
        searchId: 'old-ens',
      },
    ],
  },
}

const migrator = createMigrate({ 29: migration29 }, { debug: false })

describe('migration to v29', () => {
  it('should slim search history to WEB-6283 minimal shape', async () => {
    const result: any = await migrator(previousState, 29)
    expect(result._persist.version).toEqual(29)
    expect(result.searchHistory.results).toHaveLength(2)
    const [token, ens] = result.searchHistory.results
    expect(token).toEqual({
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: '0x0000000000000000000000000000000000000001',
      searchId: expect.any(String),
    })
    expect(token).not.toHaveProperty('symbol')
    expect(ens).toEqual({
      type: SearchResultType.ENSAddress,
      address: '0x0000000000000000000000000000000000000abc',
      searchId: expect.any(String),
    })
    expect(ens).not.toHaveProperty('ensName')
  })

  it('should handle missing searchHistory', async () => {
    const state = { _persist: { version: 28, rehydrated: true }, user: {} }
    const result: any = await migrator(state, 29)
    expect(result._persist.version).toEqual(29)
    expect(result.searchHistory).toBeUndefined()
  })

  it('should return undefined when state is undefined', async () => {
    const result = await migrator(undefined, 29)
    expect(result).toBeUndefined()
  })
})
