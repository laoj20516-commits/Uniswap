import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  type BatchedTransactionsSelectorState,
  selectBatchedTransactionById,
  selectBatchedTransactionIds,
} from 'wallet/src/features/batchedTransactions/selectors'
import {
  addBatchedTransaction,
  batchedTransactionsReducer,
  clearBatchedTransactions,
  initialBatchedTransactionsState,
  removeBatchedTransaction,
  resolveBatchedTransactionAtomic,
} from 'wallet/src/features/batchedTransactions/slice'

describe(resolveBatchedTransactionAtomic.name, () => {
  it('uses stored atomic when set', () => {
    expect(
      resolveBatchedTransactionAtomic({
        txHashes: ['0xa', '0xb'],
        chainId: UniverseChainId.Mainnet,
        requestId: 'r',
        atomic: true,
      }),
    ).toBe(true)
    expect(
      resolveBatchedTransactionAtomic({
        txHashes: ['0xa'],
        chainId: UniverseChainId.Mainnet,
        requestId: 'r',
        atomic: false,
      }),
    ).toBe(false)
  })

  it('infers from tx hash count when atomic is omitted', () => {
    expect(
      resolveBatchedTransactionAtomic({
        txHashes: ['0xa'],
        chainId: UniverseChainId.Mainnet,
        requestId: 'r',
      }),
    ).toBe(true)
    expect(
      resolveBatchedTransactionAtomic({
        txHashes: ['0xa', '0xb'],
        chainId: UniverseChainId.Mainnet,
        requestId: 'r',
      }),
    ).toBe(false)
  })
})

describe('batchedTransactions reducer', () => {
  it('should return initial state', () => {
    expect(batchedTransactionsReducer(undefined, { type: 'unknown' })).toEqual(
      initialBatchedTransactionsState,
    )
  })

  it('should add a batched transaction', () => {
    const state = batchedTransactionsReducer(
      undefined,
      addBatchedTransaction({
        batchId: '0xabc',
        txHashes: ['0xhash1'],
        requestId: 'req1',
        chainId: UniverseChainId.Mainnet,
        atomic: true,
      }),
    )
    expect(state['0xabc']).toEqual({
      txHashes: ['0xhash1'],
      requestId: 'req1',
      chainId: UniverseChainId.Mainnet,
      atomic: true,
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
        atomic: true,
      }),
    )
    state = batchedTransactionsReducer(
      state,
      addBatchedTransaction({
        batchId: '0xbbb',
        txHashes: ['0xh2', '0xh3'],
        requestId: 'r2',
        chainId: UniverseChainId.Sepolia,
        atomic: false,
      }),
    )
    expect(Object.keys(state)).toHaveLength(2)
    expect(state['0xaaa']!.txHashes).toEqual(['0xh1'])
    expect(state['0xbbb']!.txHashes).toEqual(['0xh2', '0xh3'])
  })

  it('should remove a batched transaction', () => {
    let state = batchedTransactionsReducer(
      undefined,
      addBatchedTransaction({
        batchId: '0xabc',
        txHashes: ['0xhash1'],
        requestId: 'req1',
        chainId: UniverseChainId.Mainnet,
        atomic: true,
      }),
    )
    state = batchedTransactionsReducer(state, removeBatchedTransaction('0xabc'))
    expect(state['0xabc']).toBeUndefined()
    expect(Object.keys(state)).toHaveLength(0)
  })

  it('should clear all batched transactions', () => {
    let state = batchedTransactionsReducer(
      undefined,
      addBatchedTransaction({
        batchId: '0xaaa',
        txHashes: ['0xh1'],
        requestId: 'r1',
        chainId: UniverseChainId.Mainnet,
        atomic: true,
      }),
    )
    state = batchedTransactionsReducer(
      state,
      addBatchedTransaction({
        batchId: '0xbbb',
        txHashes: ['0xh2'],
        requestId: 'r2',
        chainId: UniverseChainId.Mainnet,
        atomic: true,
      }),
    )
    state = batchedTransactionsReducer(state, clearBatchedTransactions())
    expect(state).toEqual(initialBatchedTransactionsState)
  })
})

describe('batchedTransactions selectors', () => {
  const stateWithBatches: BatchedTransactionsSelectorState = {
    batchedTransactions: {
      '0xid1': {
        txHashes: ['0xh1'],
        requestId: 'r1',
        chainId: UniverseChainId.Mainnet,
        atomic: true,
      },
      '0xid2': {
        txHashes: ['0xh2', '0xh3'],
        requestId: 'r2',
        chainId: UniverseChainId.Sepolia,
        atomic: false,
      },
    },
  }

  it('selectBatchedTransactionById returns batch when present', () => {
    expect(selectBatchedTransactionById(stateWithBatches, '0xid1')).toEqual({
      txHashes: ['0xh1'],
      requestId: 'r1',
      chainId: UniverseChainId.Mainnet,
      atomic: true,
    })
    expect(selectBatchedTransactionById(stateWithBatches, '0xid2')).toEqual({
      txHashes: ['0xh2', '0xh3'],
      requestId: 'r2',
      chainId: UniverseChainId.Sepolia,
      atomic: false,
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
    const emptyBatchedState: BatchedTransactionsSelectorState = { batchedTransactions: {} }
    expect(selectBatchedTransactionIds(emptyBatchedState)).toEqual([])
  })
})
