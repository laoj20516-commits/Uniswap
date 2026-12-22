import { act, screen, waitFor } from '@testing-library/react-native'
import { Token } from '@uniswap/sdk-core'
import type { MutableRefObject } from 'react'
import { Text } from 'react-native'
import type { ReactTestInstance } from 'react-test-renderer'
import {
  OnchainItemListOptionType,
  type OnchainItemListOption,
  type TokenOption,
} from 'uniswap/src/components/lists/items/types'
import { getStickyHeaderIndicesForProcessedRows } from 'uniswap/src/components/lists/OnchainItemList/getStickyHeaderIndicesForProcessedRows'
import type {
  ItemRowInfo,
  OnchainItemListRef,
} from 'uniswap/src/components/lists/OnchainItemList/OnchainItemList'
import { OnchainItemList } from 'uniswap/src/components/lists/OnchainItemList/OnchainItemList.native'
import {
  ProcessedRowType,
  processSectionsToRows,
} from 'uniswap/src/components/lists/OnchainItemList/processSectionsToRows'
import {
  OnchainItemSectionName,
  type OnchainItemSection,
} from 'uniswap/src/components/lists/OnchainItemList/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures'
import { renderWithProviders } from 'uniswap/src/test/render'

/** Bottom-sheet vs plain FlashList wrappers change `node.type`; match the props wired by {@link OnchainItemList}. */
function findOnchainFlashListInstance(root: ReactTestInstance): ReactTestInstance | null {
  const stack: ReactTestInstance[] = [root]
  while (stack.length) {
    const node = stack.pop()
    if (!node) {
      continue
    }
    const props = node.props as Record<string, unknown> | undefined
    const data = props?.data
    if (
      props &&
      props.estimatedItemSize === 64 &&
      Array.isArray(data) &&
      data.some(
        (row: { type?: string }) =>
          row?.type === ProcessedRowType.Header || row?.type === ProcessedRowType.Item,
      )
    ) {
      return node
    }
    node.children?.forEach((child) => {
      if (typeof child !== 'string' && typeof child !== 'number') {
        stack.push(child as ReactTestInstance)
      }
    })
  }
  return null
}

function renderTokenSymbol(info: ItemRowInfo<OnchainItemListOption>): JSX.Element {
  const { item } = info
  if (Array.isArray(item)) {
    return <Text>group</Text>
  }
  if (item.type === OnchainItemListOptionType.Token) {
    return <Text>{item.currencyInfo.currency.symbol}</Text>
  }
  return <Text>row</Text>
}

describe('OnchainItemList (native)', () => {
  const mockToken = new Token(
    1,
    '0x1234567890123456789012345678901234567890',
    18,
    'TEST',
    'Test Token',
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

  const tokenSection = (
    key: OnchainItemSectionName,
    data: OnchainItemSection<TokenOption>['data'] = [mockTokenOption],
    name?: string,
  ): OnchainItemSection<TokenOption> => ({
    sectionKey: key,
    data,
    name,
  })

  it('passes processed rows and sticky header indices to FlashList', async () => {
    const sections = [
      tokenSection(OnchainItemSectionName.SuggestedTokens, [mockTokenOption]),
      tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption, mockTokenOption], 'Yours'),
    ]
    const processed = processSectionsToRows(sections)
    const sticky = getStickyHeaderIndicesForProcessedRows(processed)

    const view = renderWithProviders(
      <OnchainItemList
        sections={sections}
        renderItem={renderTokenSymbol}
        renderSectionHeader={({ section }) => <Text>{section.name ?? section.sectionKey}</Text>}
      />,
    )

    await waitFor(() => {
      const list = view.UNSAFE_root && findOnchainFlashListInstance(view.UNSAFE_root)
      expect(list).toBeTruthy()
      expect(list!.props.data).toEqual(processed)
      expect(list!.props.stickyHeaderIndices).toEqual(sticky)
    })
  })

  it('uses custom keyExtractor for item rows', async () => {
    const sections = [tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption])]

    const view = renderWithProviders(
      <OnchainItemList
        sections={sections}
        keyExtractor={(item) =>
          !Array.isArray(item) && item.type === OnchainItemListOptionType.Token
            ? item.currencyInfo.currencyId
            : 'x'
        }
        renderItem={(info) =>
          !Array.isArray(info.item) && info.item.type === OnchainItemListOptionType.Token ? (
            <Text>{info.item.currencyInfo.currencyId}</Text>
          ) : (
            <Text>x</Text>
          )
        }
      />,
    )

    await waitFor(() => {
      const list = view.UNSAFE_root && findOnchainFlashListInstance(view.UNSAFE_root)
      expect(list).toBeTruthy()
      const itemRow = list!.props.data.find(
        (row: { type: ProcessedRowType }) => row.type === ProcessedRowType.Item,
      )
      expect(itemRow).toBeDefined()
      const index = list!.props.data.indexOf(itemRow)
      expect(list!.props.keyExtractor(itemRow, index)).toContain(mockCurrencyInfo.currencyId)
    })
  })

  it('exposes scrollToLocation on sectionListRef after mount', async () => {
    const sectionListRef: MutableRefObject<OnchainItemListRef | undefined> = { current: undefined }
    const sections = [tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption])]

    renderWithProviders(
      <OnchainItemList
        sectionListRef={sectionListRef}
        sections={sections}
        renderItem={renderTokenSymbol}
      />,
    )

    await waitFor(() => {
      expect(sectionListRef.current?.scrollToLocation).toEqual(expect.any(Function))
    })

    await act(async () => {
      sectionListRef.current?.scrollToLocation({
        itemIndex: 0,
        sectionIndex: 0,
        animated: false,
      })
    })
  })

  it('forwards ListEmptyComponent when sections produce no rows', async () => {
    renderWithProviders(
      <OnchainItemList
        sections={[]}
        ListEmptyComponent={<Text>empty-state</Text>}
        renderItem={() => <Text>x</Text>}
      />,
    )

    expect(await screen.findByText('empty-state')).toBeTruthy()
  })

  it('applies overrideItemLayout sizing for headers vs items', async () => {
    const sections = [tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption], 'Hdr')]
    const processed = processSectionsToRows(sections)

    const view = renderWithProviders(
      <OnchainItemList sections={sections} renderItem={() => <Text>t</Text>} />,
    )

    await waitFor(() => {
      const list = view.UNSAFE_root && findOnchainFlashListInstance(view.UNSAFE_root)
      expect(list).toBeTruthy()
      const headerRow = processed.find((r) => r.type === ProcessedRowType.Header)
      const itemRow = processed.find((r) => r.type === ProcessedRowType.Item)
      expect(headerRow && itemRow).toBeTruthy()

      const flashList = list!
      const layoutHeader = { size: undefined as number | undefined }
      flashList.props.overrideItemLayout(layoutHeader, headerRow)
      expect(layoutHeader.size).toBe(52)

      const suggestedSection = tokenSection(OnchainItemSectionName.SuggestedTokens, [
        mockTokenOption,
      ])
      const suggestedProcessed = processSectionsToRows([suggestedSection])
      const suggestedHeader = suggestedProcessed.find((r) => r.type === ProcessedRowType.Header)
      expect(suggestedHeader).toBeDefined()
      const layoutSuggested = { size: undefined as number | undefined }
      flashList.props.overrideItemLayout(layoutSuggested, suggestedHeader!)
      expect(layoutSuggested.size).toBe(0)

      const layoutItem = { size: undefined as number | undefined }
      flashList.props.overrideItemLayout(layoutItem, itemRow!)
      expect(layoutItem.size).toBe(64)
    })
  })
})
