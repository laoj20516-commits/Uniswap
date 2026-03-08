import { PersistState } from 'redux-persist'
import { PreV16UserState } from 'state/migrations/oldTypes'

export type PersistAppStateV10 = {
  _persist: PersistState
} & { user?: PreV16UserState & { recentConnectionMeta?: any } }

/**
 * Migration to remove recentConnectionMeta from state after wagmi migration made it redundant.
 * Must delete the key even when recentConnectionMeta is undefined (edge case: key exists with undefined value).
 */
export const migration10 = (state: PersistAppStateV10 | undefined) => {
  if (!state?.user) {
    return state
  }
  // Remove a previously-persisted variable (including when value is undefined)
  delete state.user.recentConnectionMeta

  return { ...state, _persist: { ...state._persist, version: 10 } }
}
