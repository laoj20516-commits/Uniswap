import { Token } from '@uniswap/sdk-core'
import { Text } from 'ui/src'
import {
  OnchainItemListOptionType,
  type OnchainItemListOption,
  type TokenOption,
  type TokenSelectorOption,
} from 'uniswap/src/components/lists/items/types'
import type {
  ItemRowInfo,
  OnchainItemListProps,
} from 'uniswap/src/components/lists/OnchainItemList/OnchainItemList'
import { OnchainItemList } from 'uniswap/src/components/lists/OnchainItemList/OnchainItemList.web'
import {
  ONCHAIN_WEB_ITEM_ROW_FALLBACK_HEIGHT,
  buildOnchainItemListVirtualRows,
  getOnchainItemListVirtualRowHeight,
  isHorizontalTokenRowInfo,
  isSectionHeader,
  type ListItemRowInfo,
  type ListSectionRowInfo,
  type OnchainItemListData,
} from 'uniswap/src/components/lists/OnchainItemList/onchainItemListWebPlanning'
import {
  OnchainItemSectionName,
  type OnchainItemSection,
} from 'uniswap/src/components/lists/OnchainItemList/types'
import { ITEM_SECTION_HEADER_ROW_HEIGHT } from 'uniswap/src/components/TokenSelector/constants'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures'

describe('OnchainItemList.web planning (react-window row model)', () => {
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

  const tokenRowKey: NonNullable<OnchainItemListProps<TokenOption>['keyExtractor']> = (
    row,
    _index,
  ) =>
    Array.isArray(row)
      ? row.map((t) => t.currencyInfo.currencyId).join('-')
      : row.currencyInfo.currencyId

  const renderItem = (info: ItemRowInfo<OnchainItemListOption>): JSX.Element => (
    <Text>
      {!Array.isArray(info.item) && info.item.type === OnchainItemListOptionType.Token
        ? info.item.currencyInfo?.currency.symbol ?? 'x'
        : 'x'}
    </Text>
  )

  const renderSectionHeader = (): JSX.Element => <Text>hdr</Text>

  const tokenSection = (
    key: OnchainItemSectionName,
    data: OnchainItemSection<TokenOption>['data'] = [mockTokenOption],
  ): OnchainItemSection<TokenOption> => ({
    sectionKey: key,
    data,
  })

  it('buildOnchainItemListVirtualRows prepends a section header row for non-suggested sections', () => {
    const sections = [
      tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption, mockTokenOption]),
    ]
    const rows = buildOnchainItemListVirtualRows({
      sections,
      keyExtractor: tokenRowKey,
      renderItem,
      renderSectionHeader,
      expandedItems: undefined,
    })

    expect(rows).toHaveLength(3)
    const r0 = rows[0]
    const r1 = rows[1]
    const r2 = rows[2]
    expect(r0 && isSectionHeader(r0)).toBe(true)
    expect(r1 && isSectionHeader(r1)).toBe(false)
    expect(r2 && isSectionHeader(r2)).toBe(false)
    if (r1 && r2 && !isSectionHeader(r1) && !isSectionHeader(r2)) {
      expect(r1.rowIndex).toBe(1)
      expect(r2.rowIndex).toBe(2)
    }
  })

  it('buildOnchainItemListVirtualRows skips headers for SuggestedTokens (horizontal rail)', () => {
    const sections = [tokenSection(OnchainItemSectionName.SuggestedTokens, [mockTokenOption])]
    const rows = buildOnchainItemListVirtualRows({
      sections,
      keyExtractor: tokenRowKey,
      renderItem,
      renderSectionHeader,
    })

    expect(rows).toHaveLength(1)
    const r0 = rows[0]
    expect(r0 && isSectionHeader(r0)).toBe(false)
    if (r0 && !isSectionHeader(r0)) {
      expect(r0.rowIndex).toBe(0)
    }
  })

  it('buildOnchainItemListVirtualRows marks expanded rows from expandedItems + keyExtractor', () => {
    const sections = [tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption])]
    const cid = mockTokenOption.currencyInfo.currencyId
    const rows = buildOnchainItemListVirtualRows({
      sections,
      keyExtractor: () => cid,
      renderItem,
      renderSectionHeader,
      expandedItems: [cid],
    })

    const dataRow = rows[1]
    expect(dataRow && isSectionHeader(dataRow)).toBe(false)
    if (dataRow && !isSectionHeader(dataRow)) {
      expect(dataRow.expanded).toBe(true)
    }
  })

  it('getOnchainItemListVirtualRowHeight returns 0 for missing index, header height, item fallback, then measured height', () => {
    const sections = [tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption])]
    const rows = buildOnchainItemListVirtualRows({
      sections,
      keyExtractor: (i) => tokenRowKey(i, 0),
      renderItem,
      renderSectionHeader,
    })

    expect(getOnchainItemListVirtualRowHeight(rows, 99, {})).toBe(0)
    expect(getOnchainItemListVirtualRowHeight(rows, 0, {})).toBe(ITEM_SECTION_HEADER_ROW_HEIGHT)
    expect(getOnchainItemListVirtualRowHeight(rows, 1, {})).toBe(
      ONCHAIN_WEB_ITEM_ROW_FALLBACK_HEIGHT,
    )

    const map = { 1: 132 }
    expect(getOnchainItemListVirtualRowHeight(rows, 1, map)).toBe(132)
  })

  it('getOnchainItemListVirtualRowHeight returns 0 for empty horizontal token strips (array item rows)', () => {
    /**
     * Swap input suggested rail uses `useOnchainItemListSection` with `options: [commonTokenOptions ?? []]`,
     * i.e. one section `data` row of type `TokenOption[]`. An empty strip is `data: [[]]` and virtual row `item: []`.
     */
    const suggestedEmptyStripSection: OnchainItemSection<TokenSelectorOption> = {
      sectionKey: OnchainItemSectionName.SuggestedTokens,
      data: [[]],
    }

    const renderStripRow: OnchainItemListProps<TokenSelectorOption>['renderItem'] = () => (
      <Text>strip</Text>
    )

    const headerRow: ListSectionRowInfo<TokenOption> = {
      section: { sectionKey: OnchainItemSectionName.YourTokens },
      key: OnchainItemSectionName.YourTokens,
      renderSectionHeader,
    }

    const emptyHorizontalRow: ListItemRowInfo<TokenSelectorOption> = {
      item: [],
      rowIndex: 1,
      section: suggestedEmptyStripSection,
      index: 0,
      key: 'empty-strip',
      renderItem: renderStripRow,
      expanded: false,
    }

    const headerThenEmptyHorizontal: OnchainItemListData<TokenSelectorOption>[] = [
      headerRow,
      emptyHorizontalRow,
    ]

    expect(getOnchainItemListVirtualRowHeight(headerThenEmptyHorizontal, 1, {})).toBe(0)
  })

  it('isHorizontalTokenRowInfo detects array item rows only for data rows', () => {
    const sections = [tokenSection(OnchainItemSectionName.YourTokens, [mockTokenOption])]
    const rows = buildOnchainItemListVirtualRows({
      sections,
      keyExtractor: (i) => tokenRowKey(i, 0),
      renderItem,
      renderSectionHeader,
    })

    const h = rows[0]
    const d = rows[1]
    expect(h && isHorizontalTokenRowInfo(h)).toBe(false)
    expect(d && isHorizontalTokenRowInfo(d)).toBe(false)
  })

  it('loads the real web OnchainItemList module (react-window + AutoSizer deps resolve)', () => {
    expect(OnchainItemList).toEqual(expect.any(Function))
  })
})
