import { createSlice } from '@reduxjs/toolkit'
import {
  getWebTransactionType,
  isBridgeTransactionInfo,
  PendingTransactionDetails,
  TransactionDetails,
  TransactionInfo,
} from 'state/transactions/types'
import type { BridgeTransactionInfo as UniswapBridgeTransactionInfo } from 'uniswap/src/features/transactions/types/transactionDetails'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/** account -> chainId -> txHash -> TransactionDetails */
export interface LocalWebTransactionState {
  [account: string]: {
    [chainId: number]: {
      [txHash: string]: TransactionDetails
    }
  }
}

export const initialState: LocalWebTransactionState = {}

const localTransactionSlice = createSlice({
  name: 'localWebTransactions',
  initialState,
  reducers: {
    addTransaction(
      transactions,
      {
        payload: { chainId, hash, from, ...details },
      }: {
        payload: { chainId: UniverseChainId; from: string } & Omit<
          PendingTransactionDetails,
          'status' | 'addedTime'
        >
      },
    ) {
      const byAccount = transactions[from] ?? {}
      const byChain = byAccount[chainId] ?? {}
      if (byChain[hash]) {
        throw Error('Attempted to add existing transaction.')
      }
      byChain[hash] = {
        status: TransactionStatus.Pending,
        hash,
        from,
        addedTime: Date.now(),
        ...details,
      }
      byAccount[chainId] = byChain
      transactions[from] = byAccount
    },
    clearAllTransactions(
      transactions,
      { payload: { account, chainId } }: { payload: { account: string; chainId: UniverseChainId } },
    ) {
      const byAccount = transactions[account]
      if (!byAccount?.[chainId]) {
        return
      }
      byAccount[chainId] = {}
    },
    removeTransaction(
      transactions,
      {
        payload: { account, chainId, hash },
      }: { payload: { account: string; chainId: UniverseChainId; hash: string } },
    ) {
      const tx = transactions[account]?.[chainId]?.[hash]
      if (tx) {
        delete transactions[account][chainId][hash]
      }
    },
    checkedTransaction(
      transactions,
      {
        payload: { account, chainId, hash, blockNumber, checkedAt },
      }: {
        payload: {
          account: string
          chainId: UniverseChainId
          hash: string
          blockNumber: number
          /** Defaults to Date.now() when omitted (call sites / older dispatches). */
          checkedAt?: number
        }
      },
    ) {
      const tx = transactions[account]?.[chainId]?.[hash]
      if (!tx || tx.status !== TransactionStatus.Pending) {
        return
      }
      if (!tx.lastCheckedBlockNumber) {
        tx.lastCheckedBlockNumber = blockNumber
      } else {
        tx.lastCheckedBlockNumber = Math.max(blockNumber, tx.lastCheckedBlockNumber)
      }
      tx.lastCheckedAt = checkedAt ?? Date.now()
    },
    finalizeTransaction(
      transactions,
      {
        payload: { account, chainId, hash, status, info },
      }: {
        payload: {
          account: string
          chainId: UniverseChainId
          hash: string
          status: TransactionStatus
          info?: TransactionInfo
        }
      },
    ) {
      const tx = transactions[account]?.[chainId]?.[hash]
      if (!tx) {
        return
      }
      transactions[account][chainId][hash] = {
        ...tx,
        status,
        confirmedTime: Date.now(),
        info: info ?? tx.info,
      }
    },
    confirmBridgeDeposit(
      transactions,
      {
        payload: { account, chainId, hash },
      }: {
        payload: { account: string; chainId: UniverseChainId; hash: string }
      },
    ) {
      const tx = transactions[account]?.[chainId]?.[hash]
      if (!tx || !isBridgeTransactionInfo(tx.info as TransactionInfo)) {
        return
      }
      ;(tx.info as UniswapBridgeTransactionInfo).depositConfirmed = true
    },
    updateTransactionInfo(
      transactions,
      {
        payload: { account, chainId, hash, info },
      }: {
        payload: { account: string; chainId: UniverseChainId; hash: string; info: TransactionInfo }
      },
    ) {
      const tx = transactions[account]?.[chainId]?.[hash]
      if (!tx) {
        return
      }
      const txDisplayType = getWebTransactionType(tx.info as TransactionInfo)
      const infoDisplayType = getWebTransactionType(info)
      if (txDisplayType === infoDisplayType) {
        tx.info = info
      }
    },
    applyTransactionHashToBatch(
      transactions,
      {
        payload: { account, batchId, hash, chainId },
      }: {
        payload: { account: string; batchId: string; chainId: UniverseChainId; hash: string }
      },
    ) {
      const hashlessTx = transactions[account]?.[chainId]?.[batchId]
      if (!hashlessTx) {
        return
      }
      const txWithHash = { ...hashlessTx, hash }
      delete transactions[account][chainId][batchId]
      transactions[account][chainId][hash] = txWithHash
    },
    cancelTransaction(
      transactions,
      {
        payload: { account, chainId, hash, cancelHash },
      }: {
        payload: {
          account: string
          chainId: UniverseChainId
          hash: string
          cancelHash: string
        }
      },
    ) {
      const tx = transactions[account]?.[chainId]?.[hash]
      if (tx) {
        delete transactions[account][chainId][hash]
        transactions[account][chainId][cancelHash] = {
          ...tx,
          hash: cancelHash,
          cancelled: true,
        }
      }
    },
  },
})

export const {
  addTransaction,
  updateTransactionInfo,
  applyTransactionHashToBatch,
  clearAllTransactions,
  checkedTransaction,
  finalizeTransaction,
  removeTransaction,
  cancelTransaction,
  confirmBridgeDeposit,
} = localTransactionSlice.actions
export default localTransactionSlice.reducer
