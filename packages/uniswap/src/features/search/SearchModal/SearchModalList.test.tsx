import { fireEvent } from '@testing-library/react-native'
import BottomSheet, { BottomSheetModalProvider, BottomSheetView } from '@gorhom/bottom-sheet'
import { PropsWithChildren } from 'react'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import { SearchModalList } from 'uniswap/src/features/search/SearchModal/SearchModalList'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { renderWithProviders } from 'uniswap/src/test/render'
import { OnchainItemSectionName, type OnchainItemSection } from 'uniswap/src/components/lists/OnchainItemList/types'
import {
  OnchainItemListOptionType,
  type ENSAddressOption,
  type NFTCollectionOption,
  type PoolOption,
  type SearchModalOption,
  type TokenOption,
  type UnitagOption,
  type WalletByAddressOption,
} from 'uniswap/src/components/lists/items/types'

function buildSearchFilters(): {
  query: string
  searchChainFilter: UniverseChainId
  searchTabFilter: SearchTab
} {
  return {
    query: 'uni',
    searchChainFilter: UniverseChainId.Mainnet,
    searchTabFilter: SearchTab.All,
  }
}

function buildSection(item: SearchModalOption): OnchainItemSection<SearchModalOption>[] {
  return [{ sectionKey: OnchainItemSectionName.SearchResults, data: [item] }]
}

function createTokenOption(): TokenOption {
  return {
    type: OnchainItemListOptionType.Token,
    quantity: null,
    balanceUSD: null,
    currencyInfo: {
      currencyId: '1-0x00000000000000000000000000000000000000aa',
      logoUrl: null,
      currency: {
        chainId: UniverseChainId.Mainnet,
        address: '0x00000000000000000000000000000000000000aa',
        decimals: 18,
        symbol: 'TOKA',
        name: 'Token Alpha',
        isNative: true,
      } as never,
    },
  }
}

function createPoolOption(): PoolOption {
  return {
    type: OnchainItemListOptionType.Pool,
    poolId: '0x1234567890123456789012345678901234567890',
    chainId: UniverseChainId.Mainnet,
    token0CurrencyInfo: {
      currencyId: '1-0x00000000000000000000000000000000000000aa',
      logoUrl: null,
      currency: {
        chainId: UniverseChainId.Mainnet,
        address: '0x00000000000000000000000000000000000000aa',
        decimals: 18,
        symbol: 'USDC',
        name: 'USD Coin',
        isNative: false,
      } as never,
    },
    token1CurrencyInfo: {
      currencyId: '1-0x00000000000000000000000000000000000000bb',
      logoUrl: null,
      currency: {
        chainId: UniverseChainId.Mainnet,
        address: '0x00000000000000000000000000000000000000bb',
        decimals: 18,
        symbol: 'WETH',
        name: 'Wrapped Ether',
        isNative: false,
      } as never,
    },
    protocolVersion: ProtocolVersion.V3,
    feeTier: 3000,
  }
}

function createWalletByAddressOption(): WalletByAddressOption {
  return {
    type: OnchainItemListOptionType.WalletByAddress,
    address: '0x00000000000000000000000000000000000000c1',
  }
}

function createENSOption(): ENSAddressOption {
  return {
    type: OnchainItemListOptionType.ENSAddress,
    address: '0x00000000000000000000000000000000000000c2',
    ensName: 'alpha.eth',
  }
}

function createUnitagOption(): UnitagOption {
  return {
    type: OnchainItemListOptionType.Unitag,
    address: '0x00000000000000000000000000000000000000c3',
    unitag: 'alpha',
  }
}

function createNftCollectionOption(): NFTCollectionOption {
  return {
    type: OnchainItemListOptionType.NFTCollection,
    chainId: UniverseChainId.Mainnet,
    address: '0x00000000000000000000000000000000000000d1',
    name: 'Alpha Collection',
    imageUrl: null,
    isVerified: true,
  }
}

function renderList(
  sections: OnchainItemSection<SearchModalOption>[],
  onSelect = jest.fn(),
): ReturnType<typeof renderWithProviders> & {
  navigateToTokenDetails: jest.Mock
  navigateToPoolDetails: jest.Mock
  navigateToExternalProfile: jest.Mock
  navigateToNftCollection: jest.Mock
  onSelect: jest.Mock
} {
  const navigateToTokenDetails = jest.fn()
  const navigateToPoolDetails = jest.fn()
  const navigateToExternalProfile = jest.fn()
  const navigateToNftCollection = jest.fn()

  const Wrapper = ({ children }: PropsWithChildren): JSX.Element => (
    <BottomSheetModalProvider>
      <BottomSheet index={0} snapPoints={['100%']}>
        <BottomSheetView>
          <UniswapProvider
            getCanBatchTransactions={() => false}
            handleShareToken={() => undefined}
            navigateToExternalProfile={navigateToExternalProfile}
            navigateToFiatOnRamp={() => undefined}
            navigateToNftCollection={navigateToNftCollection}
            navigateToPoolDetails={navigateToPoolDetails}
            navigateToReceive={() => undefined}
            navigateToSendFlow={() => undefined}
            navigateToSwapFlow={() => undefined}
            navigateToTokenDetails={navigateToTokenDetails}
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

  const rendered = renderWithProviders(
    <Wrapper>
      <SearchModalList
        sections={sections}
        searchFilters={buildSearchFilters()}
        onSelect={onSelect}
      />
    </Wrapper>,
  )

  return {
    ...rendered,
    navigateToTokenDetails,
    navigateToPoolDetails,
    navigateToExternalProfile,
    navigateToNftCollection,
    onSelect,
  }
}

describe('SearchModalList', () => {
  afterEach(async () => {
    await flushAsyncQueryUpdates()
  })

  beforeAll(() => {
    if (typeof (Object.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect !== 'function') {
      // eslint-disable-next-line no-extend-native -- Jest/RN: BottomSheet reads layout from ancestors; test-only stub.
      Object.defineProperty(Object.prototype, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, width: 0, height: 0, left: 0, right: 0, top: 0, bottom: 0 }),
        configurable: true,
      })
    }
  })

  it('navigates to token details and stores token history on token press', async () => {
    const token = createTokenOption()
    const view = renderList(buildSection(token))
    await flushAsyncQueryUpdates()

    fireEvent.press(view.getByTestId(`token-option-${UniverseChainId.Mainnet}-TOKA`))
    await flushAsyncQueryUpdates()

    expect(view.navigateToTokenDetails).toHaveBeenCalledWith(token.currencyInfo.currencyId)
    expect(view.onSelect).toHaveBeenCalledTimes(1)
    expect(view.store.getState().searchHistory.results[0]).toMatchObject({
      type: SearchResultType.Token,
      chainId: UniverseChainId.Mainnet,
      address: getNativeAddress(UniverseChainId.Mainnet),
    })
  })

  it('navigates to pool details and stores pool history on pool press', async () => {
    const pool = createPoolOption()
    const view = renderList(buildSection(pool))
    await flushAsyncQueryUpdates()

    fireEvent.press(view.getByText('USDC/WETH'))
    await flushAsyncQueryUpdates()

    expect(view.navigateToPoolDetails).toHaveBeenCalledWith({ chainId: pool.chainId, poolId: pool.poolId })
    expect(view.onSelect).toHaveBeenCalledTimes(1)
    expect(view.store.getState().searchHistory.results[0]).toMatchObject({
      type: SearchResultType.Pool,
      chainId: pool.chainId,
      poolId: pool.poolId,
      feeTier: pool.feeTier,
    })
  })

  it('navigates to external profile for wallet/ens/unitag and stores history', async () => {
    const wallet = createWalletByAddressOption()
    const ens = createENSOption()
    const unitag = createUnitagOption()
    const sections = [
      { sectionKey: OnchainItemSectionName.SearchResults, data: [wallet, ens, unitag] as SearchModalOption[] },
    ]
    const view = renderList(sections)
    await flushAsyncQueryUpdates()

    fireEvent.press(view.getByTestId(`wallet-item-${OnchainItemListOptionType.WalletByAddress}-${wallet.address}`))
    fireEvent.press(view.getByTestId(`wallet-item-${OnchainItemListOptionType.ENSAddress}-${ens.address}`))
    fireEvent.press(view.getByTestId(`wallet-item-${OnchainItemListOptionType.Unitag}-${unitag.address}`))
    await flushAsyncQueryUpdates()

    expect(view.navigateToExternalProfile).toHaveBeenNthCalledWith(1, { address: wallet.address })
    expect(view.navigateToExternalProfile).toHaveBeenNthCalledWith(2, { address: ens.address })
    expect(view.navigateToExternalProfile).toHaveBeenNthCalledWith(3, { address: unitag.address })
    expect(view.onSelect).toHaveBeenCalledTimes(3)
    expect(view.store.getState().searchHistory.results.map((r: { type: SearchResultType }) => r.type)).toEqual(
      expect.arrayContaining([
        SearchResultType.WalletByAddress,
        SearchResultType.ENSAddress,
        SearchResultType.Unitag,
      ]),
    )
  })

  it('navigates to nft collection and stores nft history on nft press', async () => {
    const nft = createNftCollectionOption()
    const view = renderList(buildSection(nft))
    await flushAsyncQueryUpdates()

    fireEvent.press(view.getByTestId(TestID.SearchNFTCollectionItem))
    await flushAsyncQueryUpdates()

    expect(view.navigateToNftCollection).toHaveBeenCalledWith({
      collectionAddress: nft.address,
      chainId: nft.chainId,
    })
    expect(view.onSelect).toHaveBeenCalledTimes(1)
    expect(view.store.getState().searchHistory.results[0]).toMatchObject({
      type: SearchResultType.NFTCollection,
      chainId: nft.chainId,
      address: nft.address,
    })
  })
})
