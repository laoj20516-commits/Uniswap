/**
 * Stable entry for EIP-5792 batched-call support: slice, selectors, status mapping, and call transforms.
 * Import from `wallet/src/features/batchedTransactions/publicApi` (not `index.ts` — see `check-file/no-index`).
 */
export {
  TransactionStatusCode,
  aggregateBatchStatus,
  getCallsStatusHelper,
  getTransactionStatusCode,
  isBatchStatusFinalized,
  mapTransactionStatusToEip5792Status,
} from 'wallet/src/features/batchedTransactions/eip5792Utils'
export {
  selectBatchedTransactionById,
  selectBatchedTransactionIds,
} from 'wallet/src/features/batchedTransactions/selectors'
export type { BatchedTransactionsSelectorState } from 'wallet/src/features/batchedTransactions/selectors'
export {
  addBatchedTransaction,
  batchedTransactionsReducer,
  clearBatchedTransactions,
  initialBatchedTransactionsState,
  removeBatchedTransaction,
  resolveBatchedTransactionAtomic,
} from 'wallet/src/features/batchedTransactions/slice'
export type {
  BatchedTransaction,
  BatchedTransactionsState,
} from 'wallet/src/features/batchedTransactions/slice'
export {
  generateBatchId,
  shouldSendWalletCallsSequentially,
  transactionRequestsToEthTransactions,
  transformCallsToTransactionRequests,
} from 'wallet/src/features/batchedTransactions/utils'
