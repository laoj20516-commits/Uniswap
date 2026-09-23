import { createSlice, PayloadAction } from '@reduxjs/toolkit'

/** Inactivity timeout presets (minutes) for auto-lock */
export const INACTIVITY_TIMEOUT_PRESETS = [
  { value: 1, labelKey: 'settings.setting.wallet.autoLock.after.1min' },
  { value: 5, labelKey: 'settings.setting.wallet.autoLock.after.5min' },
  { value: 15, labelKey: 'settings.setting.wallet.autoLock.after.15min' },
  { value: 60, labelKey: 'settings.setting.wallet.autoLock.after.1hr' },
  { value: 60 * 24, labelKey: 'settings.setting.wallet.autoLock.after.1day' },
] as const

const DEFAULT_INACTIVITY_MINUTES = 60 * 24 // 1 day

/** Exported for declaration emit of `extensionReducer` (combineReducers inference). */
// eslint-disable-next-line import/no-unused-modules -- required for TS4023 when emitting extensionReducer types
export interface ExtensionSettingsState {
  autoLockEnabled: boolean
  inactivityTimeoutMinutes: number
}

const initialState: ExtensionSettingsState = {
  autoLockEnabled: true,
  inactivityTimeoutMinutes: DEFAULT_INACTIVITY_MINUTES,
}

const slice = createSlice({
  name: 'extensionSettings',
  initialState,
  reducers: {
    setAutoLockEnabled: (state, { payload }: PayloadAction<boolean>) => {
      state.autoLockEnabled = payload
    },
    setInactivityTimeoutMinutes: (state, { payload }: PayloadAction<number>) => {
      state.inactivityTimeoutMinutes = Math.max(1, payload)
    },
  },
})

export const { setAutoLockEnabled, setInactivityTimeoutMinutes } = slice.actions
export const extensionSettingsReducer = slice.reducer
