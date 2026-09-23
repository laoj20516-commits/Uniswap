import {
  FilledUniswapXOrderDetails,
  SignatureDetails,
  UnfilledUniswapXOrderDetails,
} from 'state/signatures/types'
import { ConfirmedTransactionDetails, TransactionDetails } from 'state/transactions/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

interface BaseUpdate<T> {
  type: string
  chainId: UniverseChainId
  original: T
  update: Partial<T>
}

export interface TransactionUpdate extends BaseUpdate<TransactionDetails> {
  type: 'transaction'
  update: Required<Pick<ConfirmedTransactionDetails, 'status' | 'info'>> & { hash?: string }
}

export interface OrderUpdate extends BaseUpdate<SignatureDetails> {
  type: 'signature'
  update:
    | Pick<UnfilledUniswapXOrderDetails, 'swapInfo' | 'status'>
    | Pick<FilledUniswapXOrderDetails, 'swapInfo' | 'status' | 'txHash'>
}

export type ActivityUpdate = TransactionUpdate | OrderUpdate
export type OnActivityUpdate = (update: ActivityUpdate) => void

/**
 * Transaction update where the original transaction is part of an atomic batch (EIP-5792).
 * Used to make batch handling explicit in the activity updater.
 */
export type BatchTransactionUpdate = ActivityUpdate & {
  type: 'transaction'
  original: TransactionDetails & {
    batchInfo: { batchId: string; chainId: UniverseChainId; connectorId?: string }
  }
}

/** Type guard: activity is a transaction update whose original tx is part of a batch. */
export function isBatchTransactionUpdate(
  activity: ActivityUpdate,
): activity is BatchTransactionUpdate {
  const batchId = activity.type === 'transaction' ? activity.original?.batchInfo?.batchId : undefined
  return activity.type === 'transaction' && typeof batchId === 'string' && batchId.length > 0
}
