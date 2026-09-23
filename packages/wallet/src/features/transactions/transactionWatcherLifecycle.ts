import {
  isBridge,
  isClassic,
  isUniswapX,
} from 'uniswap/src/features/transactions/swap/utils/routing'
import {
  TransactionDetails,
  TransactionType,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { getLogger } from 'utilities/src/logger/logger'
import { isFORTransaction } from 'wallet/src/features/transactions/utils'

export {
  cancelOnChainTransactionWatch,
  clearOnChainTransactionWatchRegistryEntry,
  getOnChainTransactionWatchKey,
  getOnChainTransactionWatchRegistrySizeForTests,
  getOnChainTransactionWatchTaskForTests,
  registerOnChainTransactionWatchTask,
  resetOnChainTransactionWatchRegistryForTests,
} from 'wallet/src/features/transactions/onChainTransactionWatchRegistry'

/**
 * Classic/bridge txs without an on-chain hash cannot poll for receipts; UniswapX may watch via orderHash.
 */
export function shouldSkipOnChainWatch(transaction: TransactionDetails): boolean {
  if (isFORTransaction(transaction)) {
    return true
  }
  if (isUniswapX(transaction)) {
    return false
  }
  if (
    transaction.typeInfo.type === TransactionType.LocalOnRamp ||
    transaction.typeInfo.type === TransactionType.LocalOffRamp
  ) {
    return true
  }
  if (isClassic(transaction) || isBridge(transaction)) {
    if (!transaction.options?.rpcSubmissionTimestampMs) {
      return true
    }
    if (!transaction.hash) {
      getLogger().debug(
        'transactionWatcherSaga',
        'shouldSkipOnChainWatch',
        'Skipping watch until transaction hash is set',
        { chainId: transaction.chainId, id: transaction.id },
      )
      return true
    }
  }
  return false
}

export function shouldScheduleOnChainWatchFromAction(
  transaction: TransactionDetails,
  actionType: string,
  addTransactionType: string,
): boolean {
  if (shouldSkipOnChainWatch(transaction)) {
    return false
  }
  if (actionType === addTransactionType) {
    return true
  }
  if (isUniswapX(transaction)) {
    return true
  }
  if (isClassic(transaction) || isBridge(transaction)) {
    return !!(transaction.hash && transaction.options?.rpcSubmissionTimestampMs)
  }
  // Other tx types (send, wrap, …) are not receipt-polled here; avoid empty watchers.
  return false
}
