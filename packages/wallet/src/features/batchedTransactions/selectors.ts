import { BatchedTransaction } from 'wallet/src/features/batchedTransactions/slice'
import type { WalletState } from 'wallet/src/state/walletReducer'

/** Selectors only read `batchedTransactions`; callers may pass full `WalletState` or this slice. */
export type BatchedTransactionsSelectorState = Pick<WalletState, 'batchedTransactions'>

export const selectBatchedTransactionById = (
  state: BatchedTransactionsSelectorState,
  batchId: string,
): BatchedTransaction | undefined => state.batchedTransactions[batchId]

/** All batch IDs in state (for UI or cleanup). */
export const selectBatchedTransactionIds = (state: BatchedTransactionsSelectorState): string[] =>
  Object.keys(state.batchedTransactions)
