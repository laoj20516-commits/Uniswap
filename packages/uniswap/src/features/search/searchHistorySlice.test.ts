import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  addToSearchHistory,
  initialSearchHistoryState,
  searchHistoryReducer,
} from 'uniswap/src/features/search/searchHistorySlice'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { getAddress } from 'viem'

describe('searchHistorySlice wallet runtime boundary', () => {
  it.each([
    {
      label: 'ENS wallet object',
      rawWallet: {
        type: SearchResultType.ENSAddress,
        address: '0x0000000000000000000000000000000000000a11',
        ensName: 'alice.eth',
        primaryENSName: 'alice.eth',
        isRawName: true,
      },
      expectedSearchId: 'ens-0x0000000000000000000000000000000000000a11',
    },
    {
      label: 'Unitag wallet object',
      rawWallet: {
        type: SearchResultType.Unitag,
        address: '0x0000000000000000000000000000000000000b22',
        unitag: 'alice',
      },
      expectedSearchId: 'unitag-0x0000000000000000000000000000000000000b22',
    },
    {
      label: 'WalletByAddress object',
      rawWallet: {
        type: SearchResultType.WalletByAddress,
        address: '0x0000000000000000000000000000000000000c33',
        ensName: 'cached.eth',
        unitag: 'cached',
      },
      expectedSearchId: 'wallet-0x0000000000000000000000000000000000000c33',
    },
  ])('strips non-stored wallet fields when adding $label', ({ rawWallet, expectedSearchId }) => {
    const next = searchHistoryReducer(
      initialSearchHistoryState,
      // Runtime payloads can still be plain objects (e.g. rehydrated or legacy caller paths).
      addToSearchHistory({ searchResult: rawWallet as never }),
    )

    expect(next.results).toHaveLength(1)
    expect(next.results[0]).toEqual({
      type: rawWallet.type,
      address: rawWallet.address,
      searchId: expectedSearchId,
    })
    expect(next.results[0]).not.toHaveProperty('ensName')
    expect(next.results[0]).not.toHaveProperty('unitag')
    expect(next.results[0]).not.toHaveProperty('primaryENSName')
    expect(next.results[0]).not.toHaveProperty('isRawName')
  })
})

describe('searchHistorySlice WEB-6283 token persistence', () => {
  it('strips token display fields when adding a hydrated token row (navbar-style payload)', () => {
    const addr = '0x0000000000000000000000000000000000000123'
    const checksum = getAddress(addr)
    const next = searchHistoryReducer(
      initialSearchHistoryState,
      addToSearchHistory({
        searchResult: {
          type: SearchResultType.Token,
          chainId: UniverseChainId.Mainnet,
          address: checksum,
          symbol: 'ABC',
          name: 'Alpha Bravo',
          logoUrl: 'https://example.com/logo.png',
        },
      }),
    )

    expect(next.results).toHaveLength(1)
    expect(next.results[0]).toEqual({
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: checksum,
      searchId: `token-${UniverseChainId.Mainnet}-${checksum.toLowerCase()}`,
    })
    expect(next.results[0]).not.toHaveProperty('symbol')
    expect(next.results[0]).not.toHaveProperty('name')
    expect(next.results[0]).not.toHaveProperty('logoUrl')
  })
})
