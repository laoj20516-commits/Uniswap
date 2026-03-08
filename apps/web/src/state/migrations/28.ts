import { PersistState } from 'redux-persist'

type PersistAppStateV28 = {
  _persist: PersistState
  lists?: unknown
  [key: string]: unknown
}

/**
 * Migration 28: Remove lists from persisted state.
 * Token lists have been migrated from Redux to TanStack Query (WEB-3839).
 */
export const migration28 = (state: PersistAppStateV28 | undefined) => {
  if (!state) {
    return state
  }

  const { lists: _lists, ...rest } = state
  return {
    ...rest,
    _persist: { ...state._persist, version: 28 },
  }
}
