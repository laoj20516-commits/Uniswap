import { createStore, Store } from 'redux'
import reducer, {
  addTransaction,
  cancelTransaction,
  checkedTransaction,
  clearAllTransactions,
  finalizeTransaction,
  initialState,
  LocalWebTransactionState,
} from 'state/transactions/reducer'
import {
  ConfirmedTransactionDetails,
  PendingTransactionDetails,
} from 'state/transactions/types'
import { TransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const ACCOUNT_ABC = 'abc'
const ACCOUNT_0X0 = '0x0'

describe('transaction reducer', () => {
  let store: Store<LocalWebTransactionState>

  beforeEach(() => {
    store = createStore(reducer, initialState)
  })

  describe('addTransaction', () => {
    it('adds the transaction', () => {
      const beforeTime = new Date().getTime()
      store.dispatch(
        addTransaction({
          chainId: 1,
          hash: '0x0',
          from: ACCOUNT_ABC,
          nonce: 1,
          info: {
            type: TransactionType.Approve,
            tokenAddress: 'abc',
            spender: 'def',
            approvalAmount: '10000',
          },
        }),
      )
      const txs = store.getState()
      expect(txs[ACCOUNT_ABC]).toBeTruthy()
      expect(txs[ACCOUNT_ABC]?.[1]).toBeTruthy()
      expect(txs[ACCOUNT_ABC]?.[1]?.['0x0']).toBeTruthy()
      const tx = txs[ACCOUNT_ABC]?.[1]?.['0x0']
      expect(tx).toBeTruthy()
      expect(tx.hash).toEqual('0x0')
      expect(tx.from).toEqual(ACCOUNT_ABC)
      expect(tx.addedTime).toBeGreaterThanOrEqual(beforeTime)
      expect(tx.info).toEqual({
        type: TransactionType.Approve,
        tokenAddress: 'abc',
        spender: 'def',
        approvalAmount: '10000',
      })
    })
  })

  describe('finalizeTransaction', () => {
    it('no op if not valid transaction', () => {
      store.dispatch(
        finalizeTransaction({
          account: ACCOUNT_0X0,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          status: TransactionStatus.Failed,
        }),
      )
      expect(store.getState()).toEqual({})
    })
    it('sets receipt', () => {
      store.dispatch(
        addTransaction({
          hash: '0x0',
          chainId: UniverseChainId.Mainnet,
          nonce: 2,
          info: {
            type: TransactionType.Approve,
            spender: '0x0',
            tokenAddress: '0x0',
            approvalAmount: '10000',
          },
          from: ACCOUNT_0X0,
        }),
      )
      const beforeTime = new Date().getTime()
      store.dispatch(
        finalizeTransaction({
          account: ACCOUNT_0X0,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          status: TransactionStatus.Confirmed,
        }),
      )
      const tx = store.getState()[ACCOUNT_0X0]?.[UniverseChainId.Mainnet]?.[
        '0x0'
      ] as ConfirmedTransactionDetails
      expect(tx.status).toBe(TransactionStatus.Confirmed)
      expect(tx.confirmedTime).toBeGreaterThanOrEqual(beforeTime)
    })
  })

  describe('checkedTransaction', () => {
    it('no op if not valid transaction', () => {
      store.dispatch(
        checkedTransaction({
          account: ACCOUNT_0X0,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          blockNumber: 1,
        }),
      )
      expect(store.getState()).toEqual({})
    })
    it('sets lastCheckedBlockNumber and lastCheckedAt', () => {
      store.dispatch(
        addTransaction({
          hash: '0x0',
          chainId: UniverseChainId.Mainnet,
          nonce: 3,
          info: {
            type: TransactionType.Approve,
            spender: '0x0',
            tokenAddress: '0x0',
            approvalAmount: '10000',
          },
          from: ACCOUNT_0X0,
        }),
      )
      const before = Date.now()
      store.dispatch(
        checkedTransaction({
          account: ACCOUNT_0X0,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          blockNumber: 1,
          checkedAt: before,
        }),
      )
      const tx = store.getState()[ACCOUNT_0X0]?.[UniverseChainId.Mainnet]?.[
        '0x0'
      ] as PendingTransactionDetails
      expect(tx.lastCheckedBlockNumber).toEqual(1)
      expect(tx.lastCheckedAt).toEqual(before)
    })
    it('never decreases lastCheckedBlockNumber and refreshes lastCheckedAt', () => {
      store.dispatch(
        addTransaction({
          hash: '0x0',
          chainId: UniverseChainId.Mainnet,
          nonce: 4,
          info: {
            type: TransactionType.Approve,
            spender: '0x0',
            tokenAddress: '0x0',
            approvalAmount: '10000',
          },
          from: ACCOUNT_0X0,
        }),
      )
      store.dispatch(
        checkedTransaction({
          account: ACCOUNT_0X0,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          blockNumber: 3,
          checkedAt: 1_000,
        }),
      )
      store.dispatch(
        checkedTransaction({
          account: ACCOUNT_0X0,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          blockNumber: 1,
          checkedAt: 2_000,
        }),
      )
      const tx = store.getState()[ACCOUNT_0X0]?.[UniverseChainId.Mainnet]?.[
        '0x0'
      ] as PendingTransactionDetails
      expect(tx.lastCheckedBlockNumber).toEqual(3)
      expect(tx.lastCheckedAt).toEqual(2_000)
    })
  })

  describe('clearAllTransactions', () => {
    it('removes all transactions for the chain', () => {
      store.dispatch(
        addTransaction({
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          nonce: 5,
          info: {
            type: TransactionType.Approve,
            spender: 'abc',
            tokenAddress: 'def',
            approvalAmount: '10000',
          },
          from: ACCOUNT_ABC,
        }),
      )
      store.dispatch(
        addTransaction({
          chainId: UniverseChainId.Optimism,
          nonce: 6,
          hash: '0x1',
          info: {
            type: TransactionType.Approve,
            spender: 'abc',
            tokenAddress: 'def',
            approvalAmount: '10000',
          },
          from: ACCOUNT_ABC,
        }),
      )
      const state = store.getState()
      expect(Object.keys(state)).toHaveLength(1)
      expect(Object.keys(state[ACCOUNT_ABC])).toHaveLength(2)
      expect(Object.keys(state[ACCOUNT_ABC]?.[UniverseChainId.Mainnet] ?? {})).toEqual(['0x0'])
      expect(Object.keys(state[ACCOUNT_ABC]?.[UniverseChainId.Optimism] ?? {})).toEqual(['0x1'])
      store.dispatch(clearAllTransactions({ account: ACCOUNT_ABC, chainId: UniverseChainId.Mainnet }))
      const stateAfter = store.getState()
      expect(Object.keys(stateAfter[ACCOUNT_ABC])).toHaveLength(2)
      expect(Object.keys(stateAfter[ACCOUNT_ABC]?.[UniverseChainId.Mainnet] ?? {})).toEqual([])
      expect(Object.keys(stateAfter[ACCOUNT_ABC]?.[UniverseChainId.Optimism] ?? {})).toEqual(['0x1'])
    })
  })

  describe('cancelTransaction', () => {
    it('replaces original tx with a cancel tx', () => {
      store.dispatch(
        addTransaction({
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          nonce: 7,
          info: {
            type: TransactionType.Approve,
            spender: 'abc',
            tokenAddress: 'def',
            approvalAmount: '10000',
          },
          from: ACCOUNT_ABC,
        }),
      )
      const originalTx = store.getState()[ACCOUNT_ABC]?.[UniverseChainId.Mainnet]?.['0x0']
      store.dispatch(
        cancelTransaction({
          account: ACCOUNT_ABC,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          cancelHash: '0x1',
        }),
      )
      const state = store.getState()
      expect(Object.keys(state)).toHaveLength(1)
      expect(Object.keys(state[ACCOUNT_ABC]?.[UniverseChainId.Mainnet] ?? {})).toEqual(['0x1'])

      const cancelTx = state[ACCOUNT_ABC]?.[UniverseChainId.Mainnet]?.['0x1']

      expect(cancelTx).toEqual({ ...originalTx, hash: '0x1', cancelled: true })
    })
    it('does not error on cancelling a non-existant tx', () => {
      store.dispatch(
        cancelTransaction({
          account: ACCOUNT_ABC,
          chainId: UniverseChainId.Mainnet,
          hash: '0x0',
          cancelHash: '0x1',
        }),
      )
      expect(store.getState()).toEqual({})
    })
  })
})
