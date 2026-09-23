import { expectSaga } from 'redux-saga-test-plan'
import { ethersTransactionResponse } from 'uniswap/src/test/fixtures'
import { checkIfTransactionInvalidated } from 'wallet/src/features/transactions/transactionWatcherSaga'
import {
  finishExpectSagaSilent,
  txDetailsPending,
} from 'wallet/src/features/transactions/transactionWatcherSaga.testSetup'
import {
  createTxInvalidationTestProvider,
  ETHERS_MISSING_TX,
} from 'wallet/src/test/mocks/providers'

describe(checkIfTransactionInvalidated, () => {
  const { provider, getTransaction, getTransactionCount } = createTxInvalidationTestProvider()
  const tx = {
    ...txDetailsPending,
    hash: '0x123',
    options: {
      ...txDetailsPending.options,
      request: { ...txDetailsPending.options.request, nonce: 5 },
    },
  }
  const requestNonce = 5

  beforeEach(() => {
    jest.clearAllMocks()
    getTransaction.mockImplementation(async () => ETHERS_MISSING_TX)
    getTransactionCount.mockResolvedValue(0)
  })

  it('returns false if transaction has no nonce', () => {
    const txWithoutNonce = {
      ...tx,
      options: { ...tx.options, request: { ...tx.options.request, nonce: undefined } },
    }
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txWithoutNonce, provider).returns(false),
    )
  })

  it('returns false if transaction has no hash', () => {
    const txWithoutHash = { ...tx, hash: undefined }
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txWithoutHash, provider).returns(false),
    )
  })

  it('returns false if provider finds the transaction', () => {
    const foundTx = ethersTransactionResponse({ hash: tx.hash })
    getTransaction.mockResolvedValueOnce(foundTx)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, tx, provider).returns(false),
    )
  })

  it('returns true if provider does not find transaction and it was not submitted via private rpc', () => {
    const txPublic = { ...tx, options: { ...tx.options, submitViaPrivateRpc: false } }
    getTransaction.mockResolvedValueOnce(ETHERS_MISSING_TX)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPublic, provider).returns(true),
    )
  })

  it('returns true if provider does not find transaction, submitted via private rpc, and nextNonce > requestNonce', () => {
    const txPrivate = { ...tx, options: { ...tx.options, submitViaPrivateRpc: true } }
    const nextNonce = requestNonce + 1
    getTransaction.mockResolvedValueOnce(ETHERS_MISSING_TX)
    getTransactionCount.mockResolvedValueOnce(nextNonce)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPrivate, provider).returns(true),
    )
  })

  it('returns false if provider does not find transaction, submitted via private rpc, and nextNonce <= requestNonce', () => {
    const txPrivate = { ...tx, options: { ...tx.options, submitViaPrivateRpc: true } }
    const nextNonce = requestNonce
    getTransaction.mockResolvedValueOnce(ETHERS_MISSING_TX)
    getTransactionCount.mockResolvedValueOnce(nextNonce)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPrivate, provider).returns(false),
    )
  })

  it('returns false if provider does not find transaction, submitted via private rpc, and nextNonce < requestNonce', () => {
    const txPrivate = { ...tx, options: { ...tx.options, submitViaPrivateRpc: true } }
    const nextNonce = requestNonce - 1
    getTransaction.mockResolvedValueOnce(ETHERS_MISSING_TX)
    getTransactionCount.mockResolvedValueOnce(nextNonce)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPrivate, provider).returns(false),
    )
  })
})
