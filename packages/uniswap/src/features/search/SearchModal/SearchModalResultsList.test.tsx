import { waitFor } from '@testing-library/react-native'
import { PropsWithChildren } from 'react'
import { SearchModalResultsList } from 'uniswap/src/features/search/SearchModal/SearchModalResultsList'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { renderWithProvidersAndFlush } from 'uniswap/src/test/render'

type RenderResultsListReadyResult = Awaited<ReturnType<typeof renderWithProvidersAndFlush>>

async function renderResultsListReady({
  activeTab,
  searchFilter,
  debouncedSearchFilter,
  debouncedParsedSearchFilter,
}: {
  activeTab: SearchTab
  searchFilter: string
  debouncedSearchFilter: string | null
  debouncedParsedSearchFilter: string | null
}): Promise<RenderResultsListReadyResult> {
  await SharedQueryClient.cancelQueries()
  await flushAsyncQueryUpdates()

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

  return renderWithProvidersAndFlush(
    <Wrapper>
      <SearchModalResultsList
        chainFilter={UniverseChainId.Mainnet}
        searchFilter={searchFilter}
        debouncedSearchFilter={debouncedSearchFilter}
        debouncedParsedSearchFilter={debouncedParsedSearchFilter}
        activeTab={activeTab}
      />
    </Wrapper>,
  )
}

const SEARCH_MODAL_RESULT_TABS: SearchTab[] = [
  SearchTab.All,
  SearchTab.Tokens,
  SearchTab.Pools,
  SearchTab.Wallets,
  SearchTab.NFTCollections,
]

describe('SearchModalResultsList', () => {
  beforeEach(async () => {
    await SharedQueryClient.cancelQueries()
    await flushAsyncQueryUpdates()
  })

  it.each(SEARCH_MODAL_RESULT_TABS)(
    'renders without crashing for tab %s with real data hooks',
    async (activeTab) => {
      const view = await renderResultsListReady({
        activeTab,
        searchFilter: 'uni',
        debouncedSearchFilter: 'uni',
        debouncedParsedSearchFilter: null,
      })
      try {
        await waitFor(
          () => {
            const errorTitles = view.queryAllByText('Couldn’t load search results')
            const emptyStates = view.queryAllByText('No results found.')
            const retryButtons = view.queryAllByText('Retry')
            expect(
              errorTitles.length + emptyStates.length + retryButtons.length + Number(Boolean(view.toJSON())),
            ).toBeGreaterThan(0)
          },
          { timeout: 12_000 },
        )
      } finally {
        view.unmount()
        await SharedQueryClient.cancelQueries()
        await flushAsyncQueryUpdates()
      }
    },
  )

  it('renders while user is typing (searchFilter diverges from debounced value)', async () => {
    const view = await renderResultsListReady({
      activeTab: SearchTab.All,
      searchFilter: 'uniswap',
      debouncedSearchFilter: 'uni',
      debouncedParsedSearchFilter: null,
    })
    try {
      await waitFor(() => {
        expect(view.toJSON()).toBeTruthy()
        const shimmers = [
          ...view.queryAllByTestId('shimmer'),
          ...view.queryAllByTestId('shimmer-placeholder'),
        ]
        expect(shimmers.length).toBeGreaterThan(0)
      })
    } finally {
      view.unmount()
      await SharedQueryClient.cancelQueries()
      await flushAsyncQueryUpdates()
    }
  })
})
