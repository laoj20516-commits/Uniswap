import BottomSheet, { BottomSheetModalProvider, BottomSheetView } from '@gorhom/bottom-sheet'
import { fireEvent, waitFor } from '@testing-library/react-native'
import { PropsWithChildren } from 'react'
import type { PoolOption, SearchModalOption } from 'uniswap/src/components/lists/items/types'
import type { OnchainItemSection } from 'uniswap/src/components/lists/OnchainItemList/types'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getMockTrendingPoolsSection } from 'uniswap/src/features/search/SearchModal/mocks'
import { SearchModalList } from 'uniswap/src/features/search/SearchModal/SearchModalList'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import { renderWithProviders } from 'uniswap/src/test/render'

const ROW_COUNT = 3

function renderTrendingPoolsSection(onSelect = jest.fn()): {
  view: ReturnType<typeof renderWithProviders>
  sections: OnchainItemSection<SearchModalOption>[]
  navigateToPoolDetails: jest.Mock
  onSelect: jest.Mock
} {
  const sections = getMockTrendingPoolsSection(ROW_COUNT) as OnchainItemSection<SearchModalOption>[]
  const navigateToPoolDetails = jest.fn()

  const Wrapper = ({ children }: PropsWithChildren): JSX.Element => (
    <BottomSheetModalProvider>
      <BottomSheet index={0} snapPoints={['100%']}>
        <BottomSheetView>
          <UniswapProvider
            getCanBatchTransactions={() => false}
            handleShareToken={() => undefined}
            navigateToExternalProfile={() => undefined}
            navigateToFiatOnRamp={() => undefined}
            navigateToNftCollection={() => undefined}
            navigateToPoolDetails={navigateToPoolDetails}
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
        </BottomSheetView>
      </BottomSheet>
    </BottomSheetModalProvider>
  )

  const view = renderWithProviders(
    <Wrapper>
      <SearchModalList
        sections={sections}
        loading={false}
        searchFilters={{
          searchChainFilter: UniverseChainId.Mainnet,
          searchTabFilter: SearchTab.Pools,
        }}
        onSelect={onSelect}
      />
    </Wrapper>,
  )

  return { view, sections, navigateToPoolDetails, onSelect }
}

describe('SearchModal mocks (trending pools section)', () => {
  beforeAll(() => {
    if (
      typeof (Object.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect !==
      'function'
    ) {
      // eslint-disable-next-line no-extend-native -- Jest/RN: BottomSheet reads layout from ancestors; test-only stub.
      Object.defineProperty(Object.prototype, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, width: 0, height: 0, left: 0, right: 0, top: 0, bottom: 0 }),
        configurable: true,
      })
    }
  })

  it('getMockTrendingPoolsSection should assign a unique poolId per row', () => {
    const sections = getMockTrendingPoolsSection(ROW_COUNT)
    const poolIds = sections[0]?.data.map((row) => row.poolId) ?? []

    expect(poolIds).toHaveLength(ROW_COUNT)
    expect(new Set(poolIds).size).toBe(ROW_COUNT)
  })

  it('should render all trending pool rows via SearchModalList without duplicate-key issues', async () => {
    const { view } = renderTrendingPoolsSection()

    await waitFor(() => {
      expect(view.getAllByText('USDC/WETH')).toHaveLength(ROW_COUNT)
    })
  })

  it('should navigate to the pressed pool using that row poolId', async () => {
    const { view, sections, navigateToPoolDetails, onSelect } = renderTrendingPoolsSection()
    const secondPool = sections[0]!.data[1]! as PoolOption

    await waitFor(() => {
      expect(view.getAllByText('USDC/WETH').length).toBe(ROW_COUNT)
    })

    fireEvent.press(view.getAllByText('USDC/WETH')[1]!)

    expect(navigateToPoolDetails).toHaveBeenCalledWith({
      chainId: secondPool.chainId,
      poolId: secondPool.poolId,
    })
    expect(onSelect).toHaveBeenCalledTimes(1)
  })
})
