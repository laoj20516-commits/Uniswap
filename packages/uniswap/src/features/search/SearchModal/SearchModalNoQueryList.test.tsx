import { fireEvent, waitFor } from '@testing-library/react-native'
import { PropsWithChildren } from 'react'
import { SearchModalNoQueryList } from 'uniswap/src/features/search/SearchModal/SearchModalNoQueryList'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { renderWithProviders } from 'uniswap/src/test/render'

function renderNoQueryList(activeTab: SearchTab): ReturnType<typeof renderWithProviders> {
  const Wrapper = ({ children }: PropsWithChildren): JSX.Element => (
    <UniswapProvider
      getCanBatchTransactions={() => false}
      handleShareToken={() => undefined}
      navigateToExternalProfile={() => undefined}
      navigateToFiatOnRamp={() => undefined}
      navigateToNftCollection={() => undefined}
      navigateToPoolDetails={() => undefined}
      navigateToReceive={() => undefined}
      navigateToSendFlow={() => undefined}
      navigateToSwapFlow={() => undefined}
      navigateToTokenDetails={() => undefined}
      signer={undefined}
      useProviderHook={() => undefined}
      onSwapChainsChanged={() => undefined}
    >
      {children}
    </UniswapProvider>
  )

  return renderWithProviders(
    <Wrapper>
      <SearchModalNoQueryList
        chainFilter={UniverseChainId.Mainnet}
        activeTab={activeTab}
      />
    </Wrapper>,
    {
      preloadedState: {
        searchHistory: {
          results: [
            {
              type: SearchResultType.Token,
              chainId: UniverseChainId.Mainnet,
              address: '0x0000000000000000000000000000000000000000',
              searchId: 'token-1-0x0000000000000000000000000000000000000000',
            },
            {
              type: SearchResultType.WalletByAddress,
              address: '0x00000000000000000000000000000000000000c1',
              searchId: 'wallet-0x00000000000000000000000000000000000000c1',
            },
          ],
        },
      },
    },
  )
}

describe('SearchModalNoQueryList', () => {
  it('renders recent section and clears search history from clear button', async () => {
    const view = renderNoQueryList(SearchTab.Wallets)
    await flushAsyncQueryUpdates()

    await waitFor(() => {
      expect(view.getAllByText('Clear').length).toBeGreaterThan(0)
    })

    fireEvent.press(view.getAllByText('Clear')[0] as Parameters<typeof fireEvent.press>[0])
    await flushAsyncQueryUpdates()

    expect(view.store.getState().searchHistory.results).toEqual([])
    view.unmount()
    await flushAsyncQueryUpdates()
  })

  it('renders without crashing for all no-query tabs', async () => {
    const allTabs: SearchTab[] = [
      SearchTab.All,
      SearchTab.Tokens,
      SearchTab.Pools,
      SearchTab.Wallets,
      SearchTab.NFTCollections,
    ]

    for (const tab of allTabs) {
      const view = renderNoQueryList(tab)
      await flushAsyncQueryUpdates()

      await waitFor(() => {
        const clearButtons = view.queryAllByText('Clear')
        const errorTitles = view.queryAllByText('Couldn’t load search results')
        const emptyStates = view.queryAllByText('No results found.')
        expect(clearButtons.length + errorTitles.length + emptyStates.length).toBeGreaterThan(0)
      })

      view.unmount()
      await flushAsyncQueryUpdates()
    }
  })
})
