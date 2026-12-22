import { act, waitFor } from '@testing-library/react-native'
import { OnchainItemListOptionType } from 'uniswap/src/components/lists/items/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useRecentlySearchedOptions } from 'uniswap/src/features/search/SearchModal/hooks/useRecentlySearchedOptions'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { renderHookWithProviders } from 'uniswap/src/test/render'

async function flushAsyncUpdates(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('useRecentlySearchedOptions', () => {
  it('hydrates wallet history into wallet options in original order', async () => {
    const hook = renderHookWithProviders(
      () =>
        useRecentlySearchedOptions({
          chainFilter: UniverseChainId.Mainnet,
          activeTab: SearchTab.Wallets,
          numberOfRecentSearchResults: 10,
        }),
      {
        preloadedState: {
          searchHistory: {
            results: [
              {
                type: SearchResultType.WalletByAddress,
                address: '0x00000000000000000000000000000000000000a1',
                searchId: 'wallet-0x00000000000000000000000000000000000000a1',
              },
              {
                type: SearchResultType.ENSAddress,
                address: '0x00000000000000000000000000000000000000a2',
                searchId: 'ens-0x00000000000000000000000000000000000000a2',
              },
              {
                type: SearchResultType.Unitag,
                address: '0x00000000000000000000000000000000000000a3',
                searchId: 'unitag-0x00000000000000000000000000000000000000a3',
              },
            ],
          },
        },
      },
    )

    await flushAsyncUpdates()

    await waitFor(() => {
      expect(hook.result.current).toHaveLength(3)
    })

    expect(hook.result.current.map((item) => item.type)).toEqual([
      OnchainItemListOptionType.WalletByAddress,
      OnchainItemListOptionType.ENSAddress,
      OnchainItemListOptionType.Unitag,
    ])
  })

  it('applies tab filter and returns empty for wallet-only history on token tab', async () => {
    const hook = renderHookWithProviders(
      () =>
        useRecentlySearchedOptions({
          chainFilter: UniverseChainId.Mainnet,
          activeTab: SearchTab.Tokens,
          numberOfRecentSearchResults: 10,
        }),
      {
        preloadedState: {
          searchHistory: {
            results: [
              {
                type: SearchResultType.WalletByAddress,
                address: '0x00000000000000000000000000000000000000b1',
                searchId: 'wallet-0x00000000000000000000000000000000000000b1',
              },
            ],
          },
        },
      },
    )

    await flushAsyncUpdates()
    expect(hook.result.current).toEqual([])
  })
})
