import { PersistState } from 'redux-persist'
import { SearchResult, SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { searchResultId } from 'uniswap/src/features/search/searchHistorySlice'
import { tokenAddressOrNativeAddress } from 'uniswap/src/features/search/utils'

export type PersistAppStateV17 = {
  _persist: PersistState
  searchHistory?: {
    results: SearchResult[]
  }
}

/**
 * Move potentially invalid native asset search history items to valid format
 */
export const migration17 = (state: PersistAppStateV17 | undefined) => {
  if (!state) {
    return undefined
  }

  const newState: any = { ...state }

  // Amend recently searched native assets: canonical GraphQL form uses `null` for native on most chains.
  // `tokenAddressOrNativeAddress` returns `null` for native placeholders (e.g. 0xeeee… on Ethereum).
  newState.searchHistory.results.forEach((result: SearchResult) => {
    if (result.type === SearchResultType.Token && result.address) {
      const canonicalAddress = tokenAddressOrNativeAddress(result.address, result.chainId)
      if (canonicalAddress === null) {
        ;(result as { address: string | null }).address = null
        result.searchId = searchResultId(result)
      } else if (result.address !== canonicalAddress) {
        ;(result as { address: string }).address = canonicalAddress
        result.searchId = searchResultId(result)
      }
    }
  })

  // dedupe search history
  const dedupedSearchHistory = newState.searchHistory.results.filter(
    (result: SearchResult, index: number, self: SearchResult[]) =>
      self.findIndex((t) => t.searchId === result.searchId) === index,
  )

  newState.searchHistory.results = dedupedSearchHistory

  return { ...newState, _persist: { ...state._persist, version: 17 } }
}
