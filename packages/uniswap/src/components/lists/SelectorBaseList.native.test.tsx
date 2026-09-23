import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { Token } from '@uniswap/sdk-core'
import { Text } from 'react-native'
import type { ItemRowInfo } from 'uniswap/src/components/lists/OnchainItemList/OnchainItemList'
import {
  OnchainItemSectionName,
  type OnchainItemSection,
} from 'uniswap/src/components/lists/OnchainItemList/types'
import { SelectorBaseList } from 'uniswap/src/components/lists/SelectorBaseList'
import {
  OnchainItemListOptionType,
  type OnchainItemListOption,
  type TokenOption,
} from 'uniswap/src/components/lists/items/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { renderWithProviders } from 'uniswap/src/test/render'

function renderTokenSymbol(info: ItemRowInfo<OnchainItemListOption>): JSX.Element {
  const { item } = info
  if (Array.isArray(item)) {
    return <Text>group</Text>
  }
  if (item.type === OnchainItemListOptionType.Token) {
    return <Text>{item.currencyInfo?.currency.symbol ?? 'x'}</Text>
  }
  return <Text>row</Text>
}

describe('SelectorBaseList', () => {
  afterEach(async () => {
    await flushAsyncQueryUpdates()
  })

  const mockToken = new Token(
    1,
    '0x1234567890123456789012345678901234567890',
    18,
    'LIST',
    'List Token',
  )

  const mockCurrencyInfo: CurrencyInfo = {
    currency: mockToken,
    currencyId: '1-0x1234567890123456789012345678901234567890',
    logoUrl: null,
    safetyInfo: benignSafetyInfo,
    isSpam: false,
  }

  const mockTokenOption: TokenOption = {
    type: OnchainItemListOptionType.Token,
    currencyInfo: mockCurrencyInfo,
    quantity: null,
    balanceUSD: null,
  }

  function tokenSection(
    key: OnchainItemSectionName,
    data: OnchainItemSection<TokenOption>['data'] = [mockTokenOption],
    name?: string,
  ): OnchainItemSection<TokenOption> {
    return {
      sectionKey: key,
      data,
      name,
    }
  }

  it('renders rows from sections via real OnchainItemList (native)', async () => {
    const sections = [
      tokenSection(OnchainItemSectionName.TrendingTokens, [mockTokenOption], 'Trending'),
    ]

    renderWithProviders(
      <SelectorBaseList<TokenOption>
        sections={sections}
        loading={false}
        renderItem={renderTokenSymbol}
        keyExtractor={(item, index) =>
          Array.isArray(item) ? `group-${index}` : `${item.currencyInfo.currencyId}-${index}`
        }
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('LIST')).toBeTruthy()
    })
  })

  it('shows BaseCard error state and invokes refetch when hasError', async () => {
    const refetch = jest.fn()

    renderWithProviders(
      <SelectorBaseList<TokenOption>
        hasError
        refetch={refetch}
        errorText="Custom load error"
        sections={[]}
        loading={false}
        renderItem={renderTokenSymbol}
        keyExtractor={() => 'x'}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('Custom load error')).toBeTruthy()
    })

    const retry = screen.getByText(/retry/i)
    fireEvent.press(retry)

    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('shows default empty copy when sections are empty and not loading', async () => {
    renderWithProviders(
      <SelectorBaseList<TokenOption>
        sections={[]}
        loading={false}
        renderItem={renderTokenSymbol}
        keyExtractor={() => 'x'}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText(/no results/i)).toBeTruthy()
    })
  })

  it('uses ListEmptyComponent when provided for empty sections', async () => {
    renderWithProviders(
      <SelectorBaseList<TokenOption>
        sections={[]}
        loading={false}
        emptyElement={<Text>Custom empty state</Text>}
        renderItem={renderTokenSymbol}
        keyExtractor={() => 'x'}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('Custom empty state')).toBeTruthy()
    })
    expect(screen.queryByText(/no results/i)).toBeNull()
  })

  it('shows loading skeleton branch when loading with no sections', async () => {
    renderWithProviders(
      <SelectorBaseList<TokenOption>
        loading
        sections={[]}
        renderItem={renderTokenSymbol}
        keyExtractor={() => 'x'}
      />,
    )

    await waitFor(() => {
      expect(screen.queryByText(/no results/i)).toBeNull()
    })
  })

  it('prefers list over loading skeleton when sections are present even if loading is true', async () => {
    const sections = [tokenSection(OnchainItemSectionName.TrendingTokens, [mockTokenOption])]

    renderWithProviders(
      <SelectorBaseList<TokenOption>
        loading
        sections={sections}
        renderItem={renderTokenSymbol}
        keyExtractor={(item, index) =>
          Array.isArray(item) ? `group-${index}` : `${item.currencyInfo.currencyId}-${index}`
        }
      />,
    )

    await waitFor(() => {
      expect(screen.getByText('LIST')).toBeTruthy()
    })
  })
})
