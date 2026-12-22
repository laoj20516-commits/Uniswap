import {
  initialTransactionSettingsState,
  TransactionSettingKey,
  TransactionSettingsState,
} from 'uniswap/src/features/transactions/components/settings/slice'
import { UniswapState } from 'uniswap/src/state/uniswapReducer'

/**
 * Read transaction settings for a key, filling required fields from
 * `initialTransactionSettingsState` when partial persist omitted them.
 */
export function selectTransactionSettings(
  key: TransactionSettingKey,
): (state: UniswapState) => TransactionSettingsState {
  return (state) => {
    const raw = state.transactionSettings[key]
    if (!raw) {
      return initialTransactionSettingsState
    }
    return {
      ...initialTransactionSettingsState,
      ...raw,
      selectedProtocols: raw.selectedProtocols ?? initialTransactionSettingsState.selectedProtocols,
      isV4HookPoolsEnabled:
        raw.isV4HookPoolsEnabled ?? initialTransactionSettingsState.isV4HookPoolsEnabled,
      slippageWarningModalSeen:
        raw.slippageWarningModalSeen ?? initialTransactionSettingsState.slippageWarningModalSeen,
    }
  }
}
