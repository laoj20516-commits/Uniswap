import type { ProcessedRow } from 'uniswap/src/components/lists/OnchainItemList/processSectionsToRows'
import { ProcessedRowType } from 'uniswap/src/components/lists/OnchainItemList/processSectionsToRows'
import { OnchainItemSectionName } from 'uniswap/src/components/lists/OnchainItemList/types'

/**
 * FlashList `stickyHeaderIndices`: one index per section header row in flattened `data`.
 * Omits `SuggestedTokens` — `SectionHeader` returns null for that key, so a sticky slot would be empty / glitchy.
 */
export function getStickyHeaderIndicesForProcessedRows(
  data: ReadonlyArray<ProcessedRow>,
): number[] {
  const indices: number[] = []
  for (let i = 0; i < data.length; i++) {
    const row = data[i]
    if (!row || row.type !== ProcessedRowType.Header) {
      continue
    }
    if (row.data.section.sectionKey === OnchainItemSectionName.SuggestedTokens) {
      continue
    }
    indices.push(i)
  }
  return indices
}
