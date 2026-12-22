import type { PreloadedState } from '@reduxjs/toolkit'
import { cleanup, fireEvent, waitFor } from '@testing-library/react-native'
import { PropsWithChildren } from 'react'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchModalNoQueryList } from 'uniswap/src/features/search/SearchModal/SearchModalNoQueryList'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import type { UniswapState } from 'uniswap/src/state/uniswapReducer'
import { resetTestApolloClients } from 'uniswap/src/test/mocks/gql/provider'
import { renderWithProviders } from 'uniswap/src/test/render'

const SEARCH_HISTORY_PRELOAD: PreloadedState<UniswapState> = {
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
}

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
      <SearchModalNoQueryList chainFilter={UniverseChainId.Mainnet} activeTab={activeTab} />
    </Wrapper>,
    { preloadedState: SEARCH_HISTORY_PRELOAD },
  )
}

/** Wait until the list paints a stable surface (loaded rows, empty/error, or loading shell). */
async function waitForNoQueryListSurface(
  view: ReturnType<typeof renderWithProviders>,
  { includeLoadingShell = false }: { includeLoadingShell?: boolean } = {},
): Promise<void> {
  await waitFor(
    () => {
      const clearButtons = view.queryAllByText('Clear')
      const errorTitles = view.queryAllByText("Couldn't load search results")
      const emptyStates = view.queryAllByText('No results found.')
      const loadingShell = includeLoadingShell
        ? [...view.queryAllByTestId('shimmer'), ...view.queryAllByTestId('shimmer-placeholder')]
        : []
      expect(
        clearButtons.length + errorTitles.length + emptyStates.length + loadingShell.length,
      ).toBeGreaterThan(0)
    },
    { timeout: 12_000 },
  )
}

const NO_QUERY_TABS: SearchTab[] = [
  SearchTab.All,
  SearchTab.Tokens,
  SearchTab.Pools,
  SearchTab.Wallets,
  SearchTab.NFTCollections,
]

describe('SearchModalNoQueryList', () => {
  beforeEach(async () => {
    await SharedQueryClient.cancelQueries()
    await resetTestApolloClients()
  })

  it('renders recent section and clears search history from clear button', async () => {
    const view = renderNoQueryList(SearchTab.Wallets)
    await waitForNoQueryListSurface(view)

    fireEvent.press(view.getAllByText('Clear')[0] as Parameters<typeof fireEvent.press>[0])

    await waitFor(() => {
      expect(view.store.getState().searchHistory.results).toEqual([])
    })
  }, 20_000)

  it('renders without crashing for all no-query tabs', async () => {
    for (const tab of NO_QUERY_TABS) {
      const view = renderNoQueryList(tab)
      await waitForNoQueryListSurface(view, { includeLoadingShell: true })
      cleanup()
      await SharedQueryClient.cancelQueries()
    }
  }, 75_000)
})
