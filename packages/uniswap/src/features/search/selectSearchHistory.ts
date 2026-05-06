import { StoredSearchResult } from 'uniswap/src/features/search/SearchResult'
import { UniswapState } from 'uniswap/src/state/uniswapReducer'

export const selectSearchHistory = (state: UniswapState): StoredSearchResult[] => {
  return state.searchHistory.results
}
