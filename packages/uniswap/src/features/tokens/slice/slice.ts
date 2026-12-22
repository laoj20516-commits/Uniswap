import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { getTokenWarningDismissalKey } from 'uniswap/src/features/tokens/slice/tokenWarningDismissalKey'
import {
  BasicTokenInfo,
  SerializedToken,
  SerializedTokenMap,
} from 'uniswap/src/features/tokens/slice/types'

export interface TokensState {
  dismissedTokenWarnings: SerializedTokenMap
}

export const initialTokensState: TokensState = {
  dismissedTokenWarnings: {},
}

const slice = createSlice({
  name: 'tokens',
  initialState: initialTokensState,
  reducers: {
    dismissTokenWarning: (
      state,
      action: PayloadAction<{ token: SerializedToken | BasicTokenInfo }>,
    ) => {
      const {
        token: { chainId, address },
      } = action.payload
      const { token } = action.payload
      state.dismissedTokenWarnings[chainId] = state.dismissedTokenWarnings[chainId] || {}
      const dismissalKey = getTokenWarningDismissalKey(chainId, address)
      if (dismissalKey) {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        state.dismissedTokenWarnings[chainId]![dismissalKey] = token
      }
    },
    resetDismissedWarnings: (state) => {
      state.dismissedTokenWarnings = {}
    },
    resetTokens: () => initialTokensState,
  },
})

export const { resetTokens, dismissTokenWarning, resetDismissedWarnings } = slice.actions

export const tokensReducer = slice.reducer
