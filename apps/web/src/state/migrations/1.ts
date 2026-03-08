import { DEFAULT_DEADLINE_FROM_NOW } from 'constants/misc'
import { PersistState } from 'redux-persist'
import { PreV16UserState } from 'state/migrations/oldTypes'

export type PersistAppStateV1 = {
  _persist: PersistState
} & { user?: PreV16UserState }

/**
 * Migration: (1) Convert legacy userDeadline from seconds to minutes if needed.
 * (2) Change default from 30 minutes to 10 minutes when saved value was the old default (1800 sec or 30 min).
 */
export const migration1 = (state: PersistAppStateV1 | undefined) => {
  if (!state?.user) {
    return state
  }
  let userDeadline = state.user.userDeadline
  // Legacy state stored deadline in seconds (e.g. 600, 1800). Convert to minutes.
  if (userDeadline >= 60 && userDeadline <= 86400) {
    userDeadline = Math.round(userDeadline / 60)
  }
  if (userDeadline === 30) {
    userDeadline = DEFAULT_DEADLINE_FROM_NOW
  }
  return {
    ...state,
    user: {
      ...state.user,
      userDeadline,
    },
    _persist: {
      ...state._persist,
      version: 1,
    },
  }
}
