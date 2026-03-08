import { PersistState } from 'redux-persist'

/** Old format: chainId -> txHash -> TransactionDetails */
type OldLocalWebTransactionState = {
  [chainId: number]: {
    [txHash: string]: { from?: string; [key: string]: unknown }
  }
}

/** New format: account -> chainId -> txHash -> TransactionDetails */
type NewLocalWebTransactionState = {
  [account: string]: {
    [chainId: number]: {
      [txHash: string]: { from?: string; [key: string]: unknown }
    }
  }
}

type PersistAppStateV27 = {
  _persist: PersistState
  localWebTransactions?: OldLocalWebTransactionState
  [key: string]: unknown
}

/**
 * Migration 27: Convert localWebTransactions from chainId->txHash to account->chainId->txHash.
 * Groups transactions by account (from) for per-account access.
 */
export const migration27 = (state: PersistAppStateV27 | undefined) => {
  if (!state) {
    return undefined
  }

  const oldTxs = state.localWebTransactions
  if (!oldTxs || typeof oldTxs !== 'object') {
    return {
      ...state,
      _persist: { ...state._persist, version: 27 },
    }
  }

  const newTxs: NewLocalWebTransactionState = {}

  for (const chainIdStr of Object.keys(oldTxs)) {
    const chainId = Number(chainIdStr)
    const byHash = oldTxs[chainId]
    if (!byHash || typeof byHash !== 'object') {
      continue
    }

    for (const [txHash, tx] of Object.entries(byHash)) {
      if (!tx || typeof tx !== 'object') {
        continue
      }
      const account = tx.from && typeof tx.from === 'string' ? tx.from : 'unknown'
      if (!newTxs[account]) {
        newTxs[account] = {}
      }
      if (!newTxs[account][chainId]) {
        newTxs[account][chainId] = {}
      }
      newTxs[account][chainId][txHash] = tx
    }
  }

  return {
    ...state,
    localWebTransactions: newTxs,
    _persist: { ...state._persist, version: 27 },
  }
}
