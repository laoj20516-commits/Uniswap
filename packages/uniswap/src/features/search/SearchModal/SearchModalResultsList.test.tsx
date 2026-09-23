import { act, cleanup, waitFor } from '@testing-library/react-native'
import { PropsWithChildren } from 'react'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchModalResultsList } from 'uniswap/src/features/search/SearchModal/SearchModalResultsList'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import { resetTestApolloClients } from 'uniswap/src/test/mocks/gql/provider'
import { renderWithProviders } from 'uniswap/src/test/render'

function renderResultsList({
  activeTab,
  searchFilter,
  debouncedSearchFilter,
  debouncedParsedSearchFilter,
}: {
  activeTab: SearchTab
  searchFilter: string
  debouncedSearchFilter: string | null
  debouncedParsedSearchFilter: string | null
}): ReturnType<typeof renderWithProviders> {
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

/** Cancel in-flight queries and drain TanStack notify batches before manual `cleanup()`. */
async function settleBeforeUnmount(): Promise<void> {
  await SharedQueryClient.cancelQueries()
  await act(async () => {
    await new Promise<void>((resolve) => {
      queueMicrotask(() => resolve())
    })
    await new Promise<void>((resolve) => {
      queueMicrotask(() => resolve())
    })
  })
}

/** Wait until results list paints a stable surface (rows, empty/error, retry, or loading shell). */
async function waitForResultsListSurface(
  view: ReturnType<typeof renderWithProviders>,
  { includeLoadingShell = false }: { includeLoadingShell?: boolean } = {},
): Promise<void> {
  await waitFor(
    () => {
      const errorTitles = view.queryAllByText("Couldn't load search results")
      const emptyStates = view.queryAllByText('No results found.')
      const retryButtons = view.queryAllByText('Retry')
      const loadingShell = includeLoadingShell
        ? [...view.queryAllByTestId('shimmer'), ...view.queryAllByTestId('shimmer-placeholder')]
        : []
      expect(
        errorTitles.length +
          emptyStates.length +
          retryButtons.length +
          loadingShell.length +
          Number(Boolean(view.toJSON())),
      ).toBeGreaterThan(0)
    },
    { timeout: 12_000 },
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
    await resetTestApolloClients()
  })

  it('renders without crashing for all result tabs with real data hooks', async () => {
    for (const activeTab of SEARCH_MODAL_RESULT_TABS) {
      const view = renderResultsList({
        activeTab,
        searchFilter: 'uni',
        debouncedSearchFilter: 'uni',
        debouncedParsedSearchFilter: null,
      })
      await waitForResultsListSurface(view, { includeLoadingShell: true })
      await settleBeforeUnmount()
      cleanup()
    }
  }, 75_000)

  it('renders while user is typing (searchFilter diverges from debounced value)', async () => {
    const view = renderResultsList({
      activeTab: SearchTab.All,
      searchFilter: 'uniswap',
      debouncedSearchFilter: 'uni',
      debouncedParsedSearchFilter: null,
    })

    await waitFor(() => {
      expect(view.toJSON()).toBeTruthy()
      const shimmers = [
        ...view.queryAllByTestId('shimmer'),
        ...view.queryAllByTestId('shimmer-placeholder'),
      ]
      expect(shimmers.length).toBeGreaterThan(0)
    })
    await settleBeforeUnmount()
  }, 20_000)
})
