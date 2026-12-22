/**
 * MOB-3679: Persist transform that strips receipt and cancelRequest from each
 * TransactionDetails in the transactions slice. These fields are runtime-only
 * and should not be persisted (they are repopulated when needed).
 */
import { createTransform } from 'redux-persist'
import type { TransactionsState } from 'uniswap/src/features/transactions/slice'

function stripTransactionDetailsForPersistence(transactions: TransactionsState): TransactionsState {
  if (!transactions || typeof transactions !== 'object') {
    return transactions
  }
  const result: TransactionsState = {}
  for (const address of Object.keys(transactions)) {
    const byChain = transactions[address]
    if (!byChain || typeof byChain !== 'object') {
      continue
    }
    result[address] = {}
    const addressResult = result[address] as Record<string, unknown>
    for (const chainId of Object.keys(byChain)) {
      const byTxId = (byChain as Record<string, Record<string, unknown>>)[chainId]
      if (!byTxId || typeof byTxId !== 'object') {
        addressResult[chainId] = byTxId
        continue
      }
      const strippedByTxId: Record<string, unknown> = {}
      for (const txId of Object.keys(byTxId)) {
        const tx = byTxId[txId]
        if (tx && typeof tx === 'object' && !Array.isArray(tx)) {
          const txObj = { ...(tx as Record<string, unknown>) }
          delete txObj.receipt
          delete txObj.cancelRequest
          strippedByTxId[txId] = txObj
        } else {
          strippedByTxId[txId] = tx
        }
      }
      addressResult[chainId] = strippedByTxId
    }
  }
  return result
}

/**
 * Transform to apply when persisting: removes receipt and cancelRequest from
 * state.transactions so they are not written to storage.
 * Rehydration leaves state as-is; those fields stay undefined until set at runtime.
 */
type RootStateWithTransactions = { transactions?: TransactionsState } & Record<string, unknown>

export const transactionsPersistTransform = createTransform<
  RootStateWithTransactions,
  RootStateWithTransactions
>(
  (state) => state,
  (state, key) => {
    if (key !== 'root' || !state || typeof state !== 'object') {
      return state
    }
    if (!state.transactions) {
      return state
    }
    return {
      ...state,
      transactions: stripTransactionDetailsForPersistence(state.transactions),
    }
  },
  { whitelist: [] },
)
