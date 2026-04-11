import { PersistState } from 'redux-persist'
import { slimPersistedSearchHistoryState } from 'uniswap/src/features/search/slimPersistedSearchHistory'

type PersistAppStateV29 = {
  _persist: PersistState
  searchHistory?: {
    results?: unknown
  }
  [key: string]: unknown
}

/**
 * WEB-6283: Rehydrate-time slimming — persisted search history may contain deprecated display fields.
 * Normalize to the same minimal shape as `addToSearchHistory`.
 */
export const migration29 = (state: PersistAppStateV29 | undefined) => {
  if (!state) {
    return state
  }

  const newState = { ...state }
  if (newState.searchHistory !== undefined) {
    newState.searchHistory = slimPersistedSearchHistoryState(newState.searchHistory)
  }

  return {
    ...newState,
    _persist: { ...state._persist, version: 29 },
  }
}
