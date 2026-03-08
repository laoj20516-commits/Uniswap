import { PersistState } from 'redux-persist'

type PersistAppStateV26 = {
  _persist: PersistState
  [key: string]: unknown
}

/**
 * Migration 26: Pass-through migration for version bump.
 * Ensures state structure remains compatible when upgrading from v25.
 */
export const migration26 = (state: PersistAppStateV26 | undefined) => {
  if (!state) {
    return undefined
  }

  return {
    ...state,
    _persist: {
      ...state._persist,
      version: 26,
    },
  }
}
