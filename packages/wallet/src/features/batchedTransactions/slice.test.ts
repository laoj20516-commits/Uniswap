import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  addBatchedTransaction,
  batchedTransactionsReducer,
  clearBatchedTransactions,
  initialBatchedTransactionsState,
  removeBatchedTransaction,
} from 'wallet/src/features/batchedTransactions/slice'
import { selectBatchedTransactionById, selectBatchedTransactionIds } from 'wallet/src/features/batchedTransactions/selectors'

describe('batchedTransactions reducer', () => {
  it('should return initial state', () => {
    expect(batchedTransactionsReducer(undefined, { type: 'unknown' })).toEqual(initialBatchedTransactionsState)
  })

  it('should add a batched transaction', () => {
    const state = batchedTransactionsReducer(undefined, addBatchedTransaction({
      batchId: '0xabc',
      txHashes: ['0xhash1'],
      requestId: 'req1',
      chainId: UniverseChainId.Mainnet,
    }))
    expect(state['0xabc']).toEqual({
      txHashes: ['0xhash1'],
      requestId: 'req1',
      chainId: UniverseChainId.Mainnet,
    })
  })

  it('should add multiple batches', () => {
    let state = batchedTransactionsReducer(
      undefined,
      addBatchedTransaction({
        batchId: '0xaaa',
        txHashes: ['0xh1'],
        requestId: 'r1',
        chainId: UniverseChainId.Mainnet,
      }),
    )
    state = batchedTransactionsReducer(
      state,
      addBatchedTransaction({
        batchId: '0xbbb',
        txHashes: ['0xh2', '0xh3'],
        requestId: 'r2',
        chainId: UniverseChainId.Sepolia,
      }),
    )
    expect(Object.keys(state)).toHaveLength(2)
    expect(state['0xaaa']!.txHashes).toEqual(['0xh1'])
    expect(state['0xbbb']!.txHashes).toEqual(['0xh2', '0xh3'])
  })

  it('should remove a batched transaction', () => {
    let state = batchedTransactionsReducer(undefined, addBatchedTransaction({
      batchId: '0xabc',
      txHashes: ['0xhash1'],
      requestId: 'req1',
      chainId: UniverseChainId.Mainnet,
    }))
    state = batchedTransactionsReducer(state, removeBatchedTransaction('0xabc'))
    expect(state['0xabc']).toBeUndefined()
    expect(Object.keys(state)).toHaveLength(0)
  })

  it('should clear all batched transactions', () => {
    let state = batchedTransactionsReducer(undefined, addBatchedTransaction({
      batchId: '0xaaa',
      txHashes: ['0xh1'],
      requestId: 'r1',
      chainId: UniverseChainId.Mainnet,
    }))
    state = batchedTransactionsReducer(state, addBatchedTransaction({
      batchId: '0xbbb',
      txHashes: ['0xh2'],
      requestId: 'r2',
      chainId: UniverseChainId.Mainnet,
    }))
    state = batchedTransactionsReducer(state, clearBatchedTransactions())
    expect(state).toEqual(initialBatchedTransactionsState)
  })
})

describe('batchedTransactions selectors', () => {
  const stateWithBatches = {
    batchedTransactions: {
      '0xid1': { txHashes: ['0xh1'], requestId: 'r1', chainId: UniverseChainId.Mainnet },
      '0xid2': { txHashes: ['0xh2', '0xh3'], requestId: 'r2', chainId: UniverseChainId.Sepolia },
    },
  } as any

  it('selectBatchedTransactionById returns batch when present', () => {
    expect(selectBatchedTransactionById(stateWithBatches, '0xid1')).toEqual({
      txHashes: ['0xh1'],
      requestId: 'r1',
      chainId: UniverseChainId.Mainnet,
    })
    expect(selectBatchedTransactionById(stateWithBatches, '0xid2')).toEqual({
      txHashes: ['0xh2', '0xh3'],
      requestId: 'r2',
      chainId: UniverseChainId.Sepolia,
    })
  })

  it('selectBatchedTransactionById returns undefined when missing', () => {
    expect(selectBatchedTransactionById(stateWithBatches, '0xmissing')).toBeUndefined()
  })

  it('selectBatchedTransactionIds returns all batch ids', () => {
    const ids = selectBatchedTransactionIds(stateWithBatches)
    expect(ids).toHaveLength(2)
    expect(ids).toContain('0xid1')
    expect(ids).toContain('0xid2')
  })

  it('selectBatchedTransactionIds returns empty array when no batches', () => {
    expect(selectBatchedTransactionIds({ batchedTransactions: {} } as any)).toEqual([])
  })
})
