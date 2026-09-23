/* eslint-disable @typescript-eslint/no-explicit-any */
import { getTokenWarningDismissalKey } from 'uniswap/src/features/tokens/slice/tokenWarningDismissalKey'
import { SerializedTokenMap } from 'uniswap/src/features/tokens/slice/types'

// Mobile: 82
// Extension: 18
// Web: 21
export function unchecksumDismissedTokenWarningKeys(state: any): any {
  if (!state?.tokens?.dismissedTokenWarnings) {
    return state
  }

  const newDismissedWarnings: SerializedTokenMap = Object.entries(
    state.tokens.dismissedTokenWarnings,
  ).reduce(
    (acc, [chainId, warningsForChain]) => ({
      ...acc,
      [chainId]: Object.entries(warningsForChain as Record<string, unknown>).reduce(
        (chainAcc, [address, warning]) => {
          const numericChainId = Number(chainId)
          const dismissalKey = getTokenWarningDismissalKey(
            Number.isFinite(numericChainId) ? numericChainId : -1,
            typeof address === 'string' ? address : String(address),
          )
          return dismissalKey ? { ...chainAcc, [dismissalKey]: warning } : chainAcc
        },
        {},
      ),
    }),
    {},
  )

  return {
    ...state,
    tokens: {
      ...state.tokens,
      dismissedTokenWarnings: newDismissedWarnings,
    },
  }
}
