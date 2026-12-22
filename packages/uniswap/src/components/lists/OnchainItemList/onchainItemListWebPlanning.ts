import isArray from 'lodash/isArray'
import type { Key } from 'react'
import { ITEM_SECTION_HEADER_ROW_HEIGHT } from 'uniswap/src/components/TokenSelector/constants'
import type {
  ItemRowInfo,
  OnchainItemListProps,
  SectionRowInfo,
} from 'uniswap/src/components/lists/OnchainItemList/OnchainItemList'
import { OnchainItemSectionName } from 'uniswap/src/components/lists/OnchainItemList/types'
import type { OnchainItemListOption } from 'uniswap/src/components/lists/items/types'

/** Default `VariableSizeList` row height before `onLayout` measures real content (e.g. pool rows). */
export const ONCHAIN_WEB_ITEM_ROW_FALLBACK_HEIGHT = 64

type OnchainItemListRowInfo = {
  key: Key | undefined
}
export type ListSectionRowInfo<T extends OnchainItemListOption> = SectionRowInfo &
  OnchainItemListRowInfo &
  Pick<OnchainItemListProps<T>, 'renderSectionHeader'>
export type ListItemRowInfo<T extends OnchainItemListOption> = ItemRowInfo<T> &
  OnchainItemListRowInfo &
  Pick<OnchainItemListProps<T>, 'renderItem'>

export type OnchainItemListData<T extends OnchainItemListOption> =
  | ListItemRowInfo<T>
  | ListSectionRowInfo<T>

export function isSectionHeader<T extends OnchainItemListOption>(
  rowInfo: OnchainItemListData<T>,
): rowInfo is ListSectionRowInfo<T> {
  return !('renderItem' in rowInfo)
}

export function isHorizontalTokenRowInfo<T extends OnchainItemListOption>(
  rowInfo: OnchainItemListData<T>,
): boolean {
  const isHeader = isSectionHeader(rowInfo)
  return !isHeader && isArray(rowInfo.item)
}

/**
 * Flattens section model + metadata into the row sequence consumed by `react-window` (matches
 * {@link OnchainItemList} web `items` useMemo).
 */
export function buildOnchainItemListVirtualRows<T extends OnchainItemListOption>({
  sections,
  keyExtractor,
  renderItem,
  renderSectionHeader,
  expandedItems,
}: Pick<
  OnchainItemListProps<T>,
  'sections' | 'keyExtractor' | 'renderItem' | 'renderSectionHeader' | 'expandedItems'
>): OnchainItemListData<T>[] {
  let rowIndex = 0
  return sections.reduce((acc: OnchainItemListData<T>[], section) => {
    if (section.sectionKey !== OnchainItemSectionName.SuggestedTokens) {
      const sectionInfo: ListSectionRowInfo<T> = {
        section: {
          sectionKey: section.sectionKey,
          rightElement: section.rightElement,
          endElement: section.endElement,
        },
        key: section.sectionKey,
        renderSectionHeader,
      }
      rowIndex += 1
      acc.push(sectionInfo)
    }

    const rows = acc.concat(
      section.data.map((item, index) => {
        const itemInfo: ListItemRowInfo<T> = {
          item,
          rowIndex,
          section,
          index,
          key: keyExtractor?.(item, index),
          renderItem,
          expanded: expandedItems?.includes(keyExtractor?.(item, index) ?? '') ?? false,
        }
        rowIndex += 1
        return itemInfo
      }),
    )

    return rows
  }, [])
}

/** `itemSize` callback contract for `VariableSizeList` (matches web list). */
export function getOnchainItemListVirtualRowHeight<T extends OnchainItemListOption>(
  items: OnchainItemListData<T>[],
  index: number,
  rowHeightMap: Readonly<{ [key: number]: number }>,
): number {
  const item = items[index]

  if (!item) {
    return 0
  }

  if (!isSectionHeader(item)) {
    if (isArray(item.item) && !item.item.length) {
      return 0
    }
  }

  const measured = rowHeightMap[index]
  if (measured != null && measured > 0) {
    return measured
  }

  return isSectionHeader(item)
    ? ITEM_SECTION_HEADER_ROW_HEIGHT
    : ONCHAIN_WEB_ITEM_ROW_FALLBACK_HEIGHT
}
