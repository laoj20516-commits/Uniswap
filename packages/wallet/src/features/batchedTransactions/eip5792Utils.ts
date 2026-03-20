import { BigNumber } from '@ethersproject/bignumber'
import { SagaGenerator, select } from 'typed-redux-saga'
import { selectTransactions } from 'uniswap/src/features/transactions/selectors'
import { TransactionStatus } from 'uniswap/src/features/transactions/types/transactionDetails'
import { selectBatchedTransactionById } from 'wallet/src/features/batchedTransactions/selectors'
import { GetCallsStatusResult, GetCallsStatusResultSchema } from 'wallet/src/features/dappRequests/types'

// Helper function to map transaction status to EIP-5792 status
export function mapTransactionStatusToEip5792Status(status: TransactionStatus): string {
  switch (status) {
    case TransactionStatus.Success:
      return '0x1'
    default:
      return '0x0'
  }
}

/** EIP-5792 status codes for wallet_getCallsStatus (exported for tests). */
export enum TransactionStatusCode {
  /** Batch received but not yet completed onchain (pending). */
  Pending = 100,
  /** Batch included onchain without reverts (confirmed). */
  Success = 200,
  /** Batch not included onchain, wallet will not retry (offchain failure). */
  OffchainFailure = 400,
  /** Batch reverted completely onchain; only gas charge may have been applied (chain rules failure). */
  ChainRulesFailure = 500,
  /** Non-atomic: some txs succeeded, some reverted onchain (partial chain rules failure). */
  PartialFailure = 600,
}

/**
 * Maps a single transaction status to EIP-5792 status code (exported for tests).
 * Failed = included onchain but reverted → ChainRulesFailure (500).
 * Other finalized non-success (canceled, expired, etc.) = not included or rejected offchain → OffchainFailure (400).
 */
export function getTransactionStatusCode(status: TransactionStatus): TransactionStatusCode {
  switch (status) {
    case TransactionStatus.Replacing:
    case TransactionStatus.Pending:
    case TransactionStatus.Cancelling:
      return TransactionStatusCode.Pending
    case TransactionStatus.Success:
      return TransactionStatusCode.Success
    case TransactionStatus.Failed:
      // Tx was included onchain but reverted (receipt exists, status 0)
      return TransactionStatusCode.ChainRulesFailure
    default:
      // Canceled, FailedCancel, Expired, etc. — not included or offchain rejection
      return TransactionStatusCode.OffchainFailure
  }
}

/**
 * Aggregates per-transaction status codes into one batch status (for NON-ATOMIC batches).
 * Priority: Pending > OffchainFailure > PartialFailure > ChainRulesFailure > Success.
 */
export function aggregateBatchStatus(codes: TransactionStatusCode[]): TransactionStatusCode {
  if (codes.length === 0) return TransactionStatusCode.Pending
  const hasPending = codes.includes(TransactionStatusCode.Pending)
  const hasOffchain = codes.includes(TransactionStatusCode.OffchainFailure)
  const hasChainFailure = codes.includes(TransactionStatusCode.ChainRulesFailure)
  const hasSuccess = codes.includes(TransactionStatusCode.Success)
  if (hasPending) return TransactionStatusCode.Pending
  if (hasOffchain) return TransactionStatusCode.OffchainFailure
  if (hasChainFailure && hasSuccess) return TransactionStatusCode.PartialFailure
  if (hasChainFailure) return TransactionStatusCode.ChainRulesFailure
  return TransactionStatusCode.Success
}

/** True when batch status is not Pending (Success, OffchainFailure, ChainRulesFailure, PartialFailure). */
export function isBatchStatusFinalized(status: TransactionStatusCode): boolean {
  return status !== TransactionStatusCode.Pending
}

/**
 * Helper generator function to get the status of a batch of calls.
 * Fetches batch transaction details and associated transaction receipts from the Redux store.
 * @param batchId The ID of the batch transaction.
 * @param accountAddress The address of the account that initiated the batch.
 * @returns GetCallsStatusResult containing the status details or an error.
 */
export function* getCallsStatusHelper(
  batchId: string,
  accountAddress: string,
): SagaGenerator<{ data?: GetCallsStatusResult; error?: string }> {
  const batchedTransaction = yield* select(selectBatchedTransactionById, batchId)
  if (!batchedTransaction) {
    return { error: 'Batch transaction not found' }
  }

  const { chainId, txHashes } = batchedTransaction

  // Get all transactions for the account
  const allTransactions = yield* select(selectTransactions)
  const transactions = Object.values(allTransactions[accountAddress]?.[chainId] ?? {})

  const foundReceipts: NonNullable<GetCallsStatusResult>['receipts'] = []
  const statusCodes: TransactionStatusCode[] = []
  let hasMissingReceipt = false

  for (const hash of txHashes) {
    const transaction = transactions.find((tx) => tx.hash === hash)

    if (!transaction?.receipt) {
      hasMissingReceipt = true
      continue
    }

    const code = getTransactionStatusCode(transaction.status)
    statusCodes.push(code)
    foundReceipts.push({
      transactionHash: hash,
      status: mapTransactionStatusToEip5792Status(transaction.status),
      blockHash: transaction.receipt.blockHash,
      blockNumber: BigNumber.from(transaction.receipt.blockNumber).toHexString(),
      gasUsed: BigNumber.from(transaction.receipt.gasUsed).toHexString(),
      logs: [], // Logs not supported yet
    })
  }

  const overallStatus = hasMissingReceipt
    ? TransactionStatusCode.Pending
    : aggregateBatchStatus(statusCodes)

  const executedAtomically = txHashes.length <= 1

  const data: GetCallsStatusResult = GetCallsStatusResultSchema.parse({
    id: batchId,
    version: '2.0.0',
    chainId: BigNumber.from(chainId).toHexString(),
    status: overallStatus,
    atomic: executedAtomically,
    receipts: foundReceipts,
    capabilities: {
      atomic: { status: 'supported', optional: false },
    },
  })

  return { data }
}
