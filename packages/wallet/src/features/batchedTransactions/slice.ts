/**
 * `batchedTransactions` Redux slice: stores EIP-5792 `wallet_sendCalls` batch metadata (`batchId` → tx hashes,
 * `atomic`, etc.). Wired from Extension `handleSendCalls` and Mobile `signWcRequestSaga` after execution.
 * Status polling: `getCallsStatusHelper` + `resolveBatchedTransactionAtomic`. Legacy `atomic`: migration
 * `backfillBatchedTransactionAtomic`. Re-exports: `publicApi.ts` (not `index` — `check-file/no-index`).
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

export interface BatchedTransaction {
  txHashes: string[]
  chainId: UniverseChainId
  requestId: string
  /**
   * Whether this batch was executed as one on-chain unit (EIP-5792 `atomic`).
   * Set at `addBatchedTransaction` time; omitted on legacy persisted rows until migration.
   */
  atomic?: boolean
}

/** Resolves EIP-5792 `atomic` for `wallet_getCallsStatus`: stored value, else inferred from tx hash count. */
export function resolveBatchedTransactionAtomic(batch: BatchedTransaction): boolean {
  return batch.atomic ?? batch.txHashes.length <= 1
}

export type BatchedTransactionsState = Record<string, BatchedTransaction>

export const initialBatchedTransactionsState: BatchedTransactionsState = {}

const slice = createSlice({
  name: 'batchedTransactions',
  initialState: initialBatchedTransactionsState,
  reducers: {
    addBatchedTransaction: (
      state,
      action: PayloadAction<{
        batchId: string
        txHashes: string[]
        requestId: string
        chainId: UniverseChainId
        /** Single submitted chain tx (e.g. bundled calls) vs multiple sequential txs. */
        atomic: boolean
      }>,
    ) => {
      const { batchId, txHashes, requestId, chainId, atomic } = action.payload
      state[batchId] = { txHashes, requestId, chainId, atomic }
    },
    removeBatchedTransaction: (state, action: PayloadAction<string>) => {
      const batchId = action.payload
      delete state[batchId]
    },
    clearBatchedTransactions: () => initialBatchedTransactionsState,
  },
})

export const { addBatchedTransaction, removeBatchedTransaction, clearBatchedTransactions } =
  slice.actions

export const batchedTransactionsReducer = slice.reducer
