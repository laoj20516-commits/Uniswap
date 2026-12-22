import { FlashList } from '@shopify/flash-list'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { useWindowDimensions } from 'react-native'
import { AnimatedBottomSheetFlashList } from 'ui/src/components/AnimatedFlashList/AnimatedFlashList'
import { OnchainItemListProps } from 'uniswap/src/components/lists/OnchainItemList/OnchainItemList'
import { getStickyHeaderIndicesForProcessedRows } from 'uniswap/src/components/lists/OnchainItemList/getStickyHeaderIndicesForProcessedRows'
import {
  ProcessedRow,
  ProcessedRowType,
  processSectionsToRows,
} from 'uniswap/src/components/lists/OnchainItemList/processSectionsToRows'
import { OnchainItemSectionName } from 'uniswap/src/components/lists/OnchainItemList/types'
import { OnchainItemListOption } from 'uniswap/src/components/lists/items/types'
import { useAppInsets } from 'uniswap/src/hooks/useAppInsets'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

const TOKEN_ITEM_SIZE = 64
/** Matches `SectionHeader` vertical padding + subheading row (FlashList needs per-type size for sticky headers). */
const SECTION_HEADER_ROW_HEIGHT = 52
const AMOUNT_TO_DRAW = 18
const isSearchListDebugEnabled = readReactAppEnvVar('REACT_APP_DEBUG_SEARCH_LIST') === 'true'

export const OnchainItemList = memo(function _OnchainItemList({
  sectionListRef,
  ListEmptyComponent,
  keyExtractor,
  renderItem,
  renderSectionHeader,
  sections,
}: OnchainItemListProps<OnchainItemListOption>): JSX.Element {
  const insets = useAppInsets()
  const { width: windowWidth, height: windowHeight } = useWindowDimensions()
  const ref = useRef<FlashList<ProcessedRow>>(null)
  const estimatedListSize = useMemo(
    () => ({
      width: Math.max(1, Math.floor(windowWidth)),
      height: Math.max(TOKEN_ITEM_SIZE * 8, Math.floor(windowHeight * 0.6)),
    }),
    [windowHeight, windowWidth],
  )

  useEffect(() => {
    if (sectionListRef) {
      sectionListRef.current = {
        scrollToLocation: ({ itemIndex, sectionIndex, animated }): void => {
          ref.current?.scrollToIndex({ index: itemIndex || sectionIndex, animated })
        },
      }
    }
  }, [sectionListRef])

  const data = useMemo(() => {
    return processSectionsToRows(sections)
  }, [sections])

  const stickyHeaderIndices = useMemo(() => getStickyHeaderIndicesForProcessedRows(data), [data])

  useEffect(() => {
    if (!isSearchListDebugEnabled) {
      return
    }
    // Debug diary for flaky list rendering in bottom-sheet contexts.
    // eslint-disable-next-line no-console
    console.log('[OnchainItemList.native] data/sticky', {
      sections: sections.length,
      rows: data.length,
      stickyHeaders: stickyHeaderIndices.length,
      firstRowType: data[0]?.type ?? 'none',
    })
  }, [data, sections.length, stickyHeaderIndices.length])

  const overrideItemLayout = useCallback((layout: { size?: number }, item: ProcessedRow) => {
    if (item.type === ProcessedRowType.Header) {
      layout.size =
        item.data.section.sectionKey === OnchainItemSectionName.SuggestedTokens
          ? 0
          : SECTION_HEADER_ROW_HEIGHT
    } else {
      layout.size = TOKEN_ITEM_SIZE
    }
  }, [])

  const renderFlashListItem = useCallback(
    ({ item }: { item: ProcessedRow }) => {
      switch (item.type) {
        case ProcessedRowType.Header:
          return renderSectionHeader?.(item.data) ?? null
        case ProcessedRowType.Item:
          return renderItem(item.data)
        default:
          return null
      }
    },
    [renderItem, renderSectionHeader],
  )

  const getItemType = useCallback((item: ProcessedRow): string => item.type, [])

  const makeKey = useCallback(
    (item: ProcessedRow, index: number): string => {
      if (!keyExtractor) {
        return String(index)
      }
      switch (item.type) {
        case ProcessedRowType.Header:
          return `${item.data.section.sectionKey}-header-${index}`
        case ProcessedRowType.Item:
          return `${keyExtractor(item.data.item, index)}-${index}`
        default:
          return ''
      }
    },
    [keyExtractor],
  )
  return (
    <AnimatedBottomSheetFlashList
      ref={ref}
      data={data}
      ListEmptyComponent={ListEmptyComponent}
      estimatedItemSize={TOKEN_ITEM_SIZE}
      estimatedListSize={estimatedListSize}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: insets.bottom }}
      keyboardShouldPersistTaps="always"
      keyExtractor={makeKey}
      keyboardDismissMode="on-drag"
      renderItem={renderFlashListItem}
      getItemType={getItemType}
      overrideItemLayout={overrideItemLayout}
      showsVerticalScrollIndicator={false}
      drawDistance={TOKEN_ITEM_SIZE * AMOUNT_TO_DRAW}
      stickyHeaderIndices={stickyHeaderIndices}
    />
  )
})
