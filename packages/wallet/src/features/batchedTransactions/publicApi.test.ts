import { UniverseChainId } from 'uniswap/src/features/chains/types'
import * as eip5792Utils from 'wallet/src/features/batchedTransactions/eip5792Utils'
import type { BatchedTransactionsSelectorState } from 'wallet/src/features/batchedTransactions/publicApi'
import * as publicApi from 'wallet/src/features/batchedTransactions/publicApi'
import * as selectors from 'wallet/src/features/batchedTransactions/selectors'
import * as slice from 'wallet/src/features/batchedTransactions/slice'
import * as utils from 'wallet/src/features/batchedTransactions/utils'

describe('batchedTransactions publicApi', () => {
  it('re-exports the same function references as direct modules (barrel is passthrough)', () => {
    expect(publicApi.selectBatchedTransactionById).toBe(selectors.selectBatchedTransactionById)
    expect(publicApi.selectBatchedTransactionIds).toBe(selectors.selectBatchedTransactionIds)
    expect(publicApi.aggregateBatchStatus).toBe(eip5792Utils.aggregateBatchStatus)
    expect(publicApi.getCallsStatusHelper).toBe(eip5792Utils.getCallsStatusHelper)
    expect(publicApi.getTransactionStatusCode).toBe(eip5792Utils.getTransactionStatusCode)
    expect(publicApi.isBatchStatusFinalized).toBe(eip5792Utils.isBatchStatusFinalized)
    expect(publicApi.mapTransactionStatusToEip5792Status).toBe(
      eip5792Utils.mapTransactionStatusToEip5792Status,
    )
    expect(publicApi.TransactionStatusCode).toBe(eip5792Utils.TransactionStatusCode)
    expect(publicApi.addBatchedTransaction).toBe(slice.addBatchedTransaction)
    expect(publicApi.batchedTransactionsReducer).toBe(slice.batchedTransactionsReducer)
    expect(publicApi.clearBatchedTransactions).toBe(slice.clearBatchedTransactions)
    expect(publicApi.initialBatchedTransactionsState).toBe(slice.initialBatchedTransactionsState)
    expect(publicApi.removeBatchedTransaction).toBe(slice.removeBatchedTransaction)
    expect(publicApi.resolveBatchedTransactionAtomic).toBe(slice.resolveBatchedTransactionAtomic)
    expect(publicApi.generateBatchId).toBe(utils.generateBatchId)
    expect(publicApi.shouldSendWalletCallsSequentially).toBe(
      utils.shouldSendWalletCallsSequentially,
    )
    expect(publicApi.transactionRequestsToEthTransactions).toBe(
      utils.transactionRequestsToEthTransactions,
    )
    expect(publicApi.transformCallsToTransactionRequests).toBe(
      utils.transformCallsToTransactionRequests,
    )
  })

  it('exposes TransactionStatusCode enum values', () => {
    expect(publicApi.TransactionStatusCode.Pending).toBe(eip5792Utils.TransactionStatusCode.Pending)
    expect(publicApi.TransactionStatusCode.Success).toBe(eip5792Utils.TransactionStatusCode.Success)
  })

  it('selectors work when imported from publicApi', () => {
    const state: BatchedTransactionsSelectorState = {
      batchedTransactions: {
        b1: {
          txHashes: ['0x1'],
          chainId: 1 as never,
          requestId: 'r',
          atomic: true,
        },
      },
    }
    expect(publicApi.selectBatchedTransactionById(state, 'b1')?.requestId).toBe('r')
    expect(publicApi.selectBatchedTransactionIds(state)).toEqual(['b1'])
  })

  it('resolveBatchedTransactionAtomic behaves the same as slice entry point', () => {
    expect(
      publicApi.resolveBatchedTransactionAtomic({
        txHashes: ['0xa', '0xb'],
        chainId: UniverseChainId.Mainnet,
        requestId: 'r',
      }),
    ).toBe(false)
    expect(
      publicApi.resolveBatchedTransactionAtomic({
        txHashes: ['0xa'],
        chainId: UniverseChainId.Mainnet,
        requestId: 'r',
        atomic: true,
      }),
    ).toBe(true)
  })
})
