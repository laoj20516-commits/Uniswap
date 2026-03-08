import { PersistState } from 'redux-persist'
import {
  TransactionSettingKey,
  initialTransactionSettingsState,
} from 'uniswap/src/features/transactions/components/settings/slice'
import { initialSwapSettingsState } from 'uniswap/src/features/transactions/swap/contexts/slice'

type PersistAppStateV25 = {
  _persist: PersistState
  swapSettings?: unknown
  transactionSettings?: unknown
  delegation?: unknown
  application?: unknown
  wallets?: unknown
}

const initialDelegationState = { delegations: {}, activeChainId: undefined }
const initialApplicationState = { chainId: null, openModal: null, suppressedPopups: [] }
const initialWalletsState = { connectedWallets: [], switchingChain: false }

const initialTransactionSettingsByKey = {
  [TransactionSettingKey.Swap]: initialTransactionSettingsState,
  [TransactionSettingKey.LP]: initialTransactionSettingsState,
}

/**
 * Migration 25: Add swapSettings, transactionSettings, delegation (uniswap), application, wallets (web) to persist.
 * Ensures existing users upgrading from v24 get default values for the new slices.
 */
export const migration25 = (state: PersistAppStateV25 | undefined) => {
  if (!state) {
    return undefined
  }

  return {
    ...state,
    swapSettings: state.swapSettings ?? initialSwapSettingsState,
    transactionSettings: state.transactionSettings ?? initialTransactionSettingsByKey,
    delegation: state.delegation ?? initialDelegationState,
    application: state.application ?? initialApplicationState,
    wallets: state.wallets ?? initialWalletsState,
    _persist: {
      ...state._persist,
      version: 25,
    },
  }
}
