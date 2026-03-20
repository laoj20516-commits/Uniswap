import { expectSaga } from 'redux-saga-test-plan'
import { TransactionStatus } from 'uniswap/src/features/transactions/types/transactionDetails'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { Address } from 'viem'
import {
  aggregateBatchStatus,
  getCallsStatusHelper,
  getTransactionStatusCode,
  isBatchStatusFinalized,
  mapTransactionStatusToEip5792Status,
  TransactionStatusCode,
} from './eip5792Utils'

describe(mapTransactionStatusToEip5792Status.name, () => {
  it('returns 0x1 for Success', () => {
    expect(mapTransactionStatusToEip5792Status(TransactionStatus.Success)).toBe('0x1')
  })

  it('returns 0x0 for non-success statuses', () => {
    expect(mapTransactionStatusToEip5792Status(TransactionStatus.Pending)).toBe('0x0')
    expect(mapTransactionStatusToEip5792Status(TransactionStatus.Failed)).toBe('0x0')
    expect(mapTransactionStatusToEip5792Status(TransactionStatus.Canceled)).toBe('0x0')
  })
})

describe(getTransactionStatusCode.name, () => {
  it('maps Pending/Replacing/Cancelling to Pending (100)', () => {
    expect(getTransactionStatusCode(TransactionStatus.Pending)).toBe(TransactionStatusCode.Pending)
    expect(getTransactionStatusCode(TransactionStatus.Replacing)).toBe(TransactionStatusCode.Pending)
    expect(getTransactionStatusCode(TransactionStatus.Cancelling)).toBe(TransactionStatusCode.Pending)
  })

  it('maps Success to Success (200)', () => {
    expect(getTransactionStatusCode(TransactionStatus.Success)).toBe(TransactionStatusCode.Success)
  })

  it('maps Failed to ChainRulesFailure (500)', () => {
    expect(getTransactionStatusCode(TransactionStatus.Failed)).toBe(TransactionStatusCode.ChainRulesFailure)
  })

  it('maps Canceled/Expired/etc to OffchainFailure (400)', () => {
    expect(getTransactionStatusCode(TransactionStatus.Canceled)).toBe(TransactionStatusCode.OffchainFailure)
    expect(getTransactionStatusCode(TransactionStatus.FailedCancel)).toBe(TransactionStatusCode.OffchainFailure)
    expect(getTransactionStatusCode(TransactionStatus.Expired)).toBe(TransactionStatusCode.OffchainFailure)
  })
})

describe(aggregateBatchStatus.name, () => {
  it('returns Pending when codes is empty', () => {
    expect(aggregateBatchStatus([])).toBe(TransactionStatusCode.Pending)
  })

  it('returns Success when all Success', () => {
    expect(aggregateBatchStatus([TransactionStatusCode.Success])).toBe(TransactionStatusCode.Success)
    expect(aggregateBatchStatus([TransactionStatusCode.Success, TransactionStatusCode.Success])).toBe(
      TransactionStatusCode.Success
    )
  })

  it('returns ChainRulesFailure when all ChainRulesFailure', () => {
    expect(aggregateBatchStatus([TransactionStatusCode.ChainRulesFailure])).toBe(
      TransactionStatusCode.ChainRulesFailure
    )
  })

  it('returns PartialFailure when mix of Success and ChainRulesFailure', () => {
    expect(aggregateBatchStatus([TransactionStatusCode.Success, TransactionStatusCode.ChainRulesFailure])).toBe(
      TransactionStatusCode.PartialFailure
    )
    expect(aggregateBatchStatus([TransactionStatusCode.ChainRulesFailure, TransactionStatusCode.Success])).toBe(
      TransactionStatusCode.PartialFailure
    )
  })

  it('returns OffchainFailure when any OffchainFailure', () => {
    expect(aggregateBatchStatus([TransactionStatusCode.OffchainFailure])).toBe(
      TransactionStatusCode.OffchainFailure
    )
    expect(aggregateBatchStatus([TransactionStatusCode.Success, TransactionStatusCode.OffchainFailure])).toBe(
      TransactionStatusCode.OffchainFailure
    )
  })

  it('returns Pending when any Pending', () => {
    expect(aggregateBatchStatus([TransactionStatusCode.Pending])).toBe(TransactionStatusCode.Pending)
    expect(aggregateBatchStatus([TransactionStatusCode.Success, TransactionStatusCode.Pending])).toBe(
      TransactionStatusCode.Pending
    )
  })
})

describe(isBatchStatusFinalized.name, () => {
  it('returns false for Pending', () => {
    expect(isBatchStatusFinalized(TransactionStatusCode.Pending)).toBe(false)
  })

  it('returns true for Success, OffchainFailure, ChainRulesFailure, PartialFailure', () => {
    expect(isBatchStatusFinalized(TransactionStatusCode.Success)).toBe(true)
    expect(isBatchStatusFinalized(TransactionStatusCode.OffchainFailure)).toBe(true)
    expect(isBatchStatusFinalized(TransactionStatusCode.ChainRulesFailure)).toBe(true)
    expect(isBatchStatusFinalized(TransactionStatusCode.PartialFailure)).toBe(true)
  })
})

describe(getCallsStatusHelper.name, () => {
  const batchId = '0xabc'
  const accountAddress = '0x1234567890123456789012345678901234567890' as Address
  const chainId = UniverseChainId.Mainnet
  const txHash = '0xhash1'

  it('returns error when batch not found', () => {
    return expectSaga(getCallsStatusHelper, batchId, accountAddress)
      .withState({
        batchedTransactions: {},
        transactions: {},
      })
      .run()
      .then((result) => {
        expect(result.returnValue).toEqual({ error: 'Batch transaction not found' })
      })
  })

  it('returns Pending when batch has no receipts yet', () => {
    return expectSaga(getCallsStatusHelper, batchId, accountAddress)
      .withState({
        batchedTransactions: {
          [batchId]: { txHashes: [txHash], chainId, requestId: 'req1' },
        },
        transactions: {
          [accountAddress]: {
            [chainId]: {
              tx1: {
                hash: txHash,
                from: accountAddress,
                chainId,
                id: 'tx1',
                typeInfo: { type: 'swap' as const },
                status: TransactionStatus.Pending,
                receipt: undefined,
              },
            },
          },
        },
      } as any)
      .run()
      .then((result) => {
        expect(result.returnValue?.error).toBeUndefined()
        expect(result.returnValue?.data?.status).toBe(TransactionStatusCode.Pending)
        expect(result.returnValue?.data?.atomic).toBe(true)
        expect(result.returnValue?.data?.capabilities?.atomic).toEqual({ status: 'supported', optional: false })
      })
  })

  it('returns Success with receipt when one tx confirmed', () => {
    return expectSaga(getCallsStatusHelper, batchId, accountAddress)
      .withState({
        batchedTransactions: {
          [batchId]: { txHashes: [txHash], chainId, requestId: 'req1' },
        },
        transactions: {
          [accountAddress]: {
            [chainId]: {
              tx1: {
                hash: txHash,
                from: accountAddress,
                chainId,
                id: 'tx1',
                typeInfo: { type: 'swap' as const },
                status: TransactionStatus.Success,
                receipt: {
                  blockHash: '0xblock',
                  blockNumber: 12345,
                  gasUsed: 21000,
                  status: 1,
                },
              },
            },
          },
        },
      } as any)
      .run()
      .then((result) => {
        expect(result.returnValue?.data?.status).toBe(TransactionStatusCode.Success)
        expect(result.returnValue?.data?.receipts).toHaveLength(1)
        expect(result.returnValue?.data?.receipts?.[0].transactionHash).toBe(txHash)
        expect(result.returnValue?.data?.receipts?.[0].status).toBe('0x1')
      })
  })

  it('returns ChainRulesFailure when tx failed on chain', () => {
    return expectSaga(getCallsStatusHelper, batchId, accountAddress)
      .withState({
        batchedTransactions: {
          [batchId]: { txHashes: [txHash], chainId, requestId: 'req1' },
        },
        transactions: {
          [accountAddress]: {
            [chainId]: {
              tx1: {
                hash: txHash,
                from: accountAddress,
                chainId,
                id: 'tx1',
                typeInfo: { type: 'swap' as const },
                status: TransactionStatus.Failed,
                receipt: {
                  blockHash: '0xblock',
                  blockNumber: 12345,
                  gasUsed: 21000,
                  status: 0,
                },
              },
            },
          },
        },
      } as any)
      .run()
      .then((result) => {
        expect(result.returnValue?.data?.status).toBe(TransactionStatusCode.ChainRulesFailure)
        expect(result.returnValue?.data?.receipts?.[0].status).toBe('0x0')
      })
  })

  it('returns PartialFailure and atomic false for non-atomic batch with mixed success and revert', () => {
    const txHash2 = '0xhash2'
    return expectSaga(getCallsStatusHelper, batchId, accountAddress)
      .withState({
        batchedTransactions: {
          [batchId]: { txHashes: [txHash, txHash2], chainId, requestId: 'req1' },
        },
        transactions: {
          [accountAddress]: {
            [chainId]: {
              tx1: {
                hash: txHash,
                from: accountAddress,
                chainId,
                id: 'tx1',
                typeInfo: { type: 'swap' as const },
                status: TransactionStatus.Success,
                receipt: { blockHash: '0xb1', blockNumber: 100, gasUsed: 21000, status: 1 },
              },
              tx2: {
                hash: txHash2,
                from: accountAddress,
                chainId,
                id: 'tx2',
                typeInfo: { type: 'swap' as const },
                status: TransactionStatus.Failed,
                receipt: { blockHash: '0xb2', blockNumber: 101, gasUsed: 21000, status: 0 },
              },
            },
          },
        },
      } as any)
      .run()
      .then((result) => {
        expect(result.returnValue?.data?.status).toBe(TransactionStatusCode.PartialFailure)
        expect(result.returnValue?.data?.atomic).toBe(false)
        expect(result.returnValue?.data?.receipts).toHaveLength(2)
      })
  })
})
