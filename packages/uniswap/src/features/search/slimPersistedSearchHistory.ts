/**
 * WEB-6283: When rehydrating persisted Redux, strip search history entries to minimal stored shape
 * so old clients that saved fat objects get the same on-disk shape as new writes.
 */
import { toMinimalStoredSearchResult } from 'uniswap/src/features/search/minimalStoredSearchResult'
import { searchResultId } from 'uniswap/src/features/search/searchHistorySlice'
import type { StoredSearchResult } from 'uniswap/src/features/search/SearchResult'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'

const VALID_SEARCH_RESULT_TYPES = new Set(
  Object.values(SearchResultType).filter((v): v is SearchResultType => typeof v === 'number'),
)

export function slimPersistedSearchHistoryResults(results: unknown): StoredSearchResult[] {
  if (!Array.isArray(results)) {
    return []
  }

  const slimmed: StoredSearchResult[] = []
  for (const raw of results) {
    if (!raw || typeof raw !== 'object') {
      continue
    }
    const candidate = raw as Partial<StoredSearchResult> & { type?: unknown }
    if (typeof candidate.type !== 'number' || !VALID_SEARCH_RESULT_TYPES.has(candidate.type)) {
      continue
    }
    const minimal = toMinimalStoredSearchResult(candidate as StoredSearchResult)
    slimmed.push({ ...minimal, searchId: searchResultId(minimal) })
  }

  return slimmed.filter(
    (result, index, self) => index === self.findIndex((t) => t.searchId === result.searchId),
  )
}

export function slimPersistedSearchHistoryState(
  searchHistory: { results?: unknown } | undefined | null,
): { results: StoredSearchResult[] } {
  return { results: slimPersistedSearchHistoryResults(searchHistory?.results) }
}
