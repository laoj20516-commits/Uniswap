import { faker } from '@faker-js/faker'
import { providers } from 'ethers'
import { call, delay } from 'redux-saga/effects'
import { expectSaga } from 'redux-saga-test-plan'
import * as matchers from 'redux-saga-test-plan/matchers'
import { PollingInterval } from 'uniswap/src/constants/misc'
import { SwapStatus } from 'uniswap/src/data/tradingApi/__generated__'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import {
  addTransaction,
  cancelTransaction,
  finalizeTransaction,
  forceFetchFiatOnRampTransactions,
  transactionActions,
  updateTransaction,
} from 'uniswap/src/features/transactions/slice'
import { TransactionDetails, TransactionStatus } from 'uniswap/src/features/transactions/types/transactionDetails'
import {
  approveTransactionInfo,
  fiatPurchaseTransactionInfo,
  getTxFixtures,
  transactionDetails,
} from 'uniswap/src/test/fixtures'
import { mockApolloClient } from 'uniswap/src/test/mocks'
import { sleep } from 'utilities/src/time/timing'
import { fetchFORTransaction } from 'wallet/src/features/fiatOnRamp/api'
import { attemptCancelTransaction } from 'wallet/src/features/transactions/cancelTransactionSaga'
import {
  checkIfTransactionInvalidated,
  deleteTransaction,
  logTransactionTimeout,
  SWAP_STATUS_TO_TX_STATUS,
  transactionWatcher,
  waitForBridgeSendCompleted,
  waitForSameNonceFinalized,
  watchFiatOnRampTransaction,
  watchTransaction,
} from 'wallet/src/features/transactions/transactionWatcherSaga'
import { getProvider, getProviderManager } from 'wallet/src/features/wallet/context'
import { selectActiveAccountAddress } from 'wallet/src/features/wallet/selectors'
import { getTxProvidersMocks } from 'wallet/src/test/mocks'
import {
  DEFAULT_EXPECT_SAGA_TIMEOUT_MS,
  finishExpectSaga as finishExpectSagaBase,
  finishExpectSagaSilent as finishExpectSagaSilentBase,
  finishExpectSagaSilentNonTerminating,
  TRANSACTION_WATCHER_EXPECT_SAGA_TIMEOUT_MS,
} from 'wallet/src/test/expectSagaTest'

/** Default long bound for mocked `sleep(1000)` etc. */
const finishExpectSagaSilent = (
  chain: Parameters<typeof finishExpectSagaSilentBase>[0],
  timeoutMs: number = TRANSACTION_WATCHER_EXPECT_SAGA_TIMEOUT_MS,
): ReturnType<typeof finishExpectSagaSilentBase> => finishExpectSagaSilentBase(chain, timeoutMs)

const finishExpectSaga = (
  chain: Parameters<typeof finishExpectSagaBase>[0],
  timeoutMs: number = TRANSACTION_WATCHER_EXPECT_SAGA_TIMEOUT_MS,
): ReturnType<typeof finishExpectSagaBase> => finishExpectSagaBase(chain, timeoutMs)

const {
  ethersTxReceipt,
  txReceipt,
  finalizedTxAction,
  txDetailsPending: txDetailsPending,
} = getTxFixtures(transactionDetails({ typeInfo: fiatPurchaseTransactionInfo() }))

const ACTIVE_ACCOUNT_ADDRESS = '0x000000000000000000000000000000000000000001'

describe(transactionWatcher, () => {
  const { mockProvider, mockProviderManager } = getTxProvidersMocks(ethersTxReceipt)

  it('Triggers watchers successfully', () => {
    const approveTxDetailsPending = transactionDetails({
      typeInfo: approveTransactionInfo(),
      status: TransactionStatus.Pending,
      hash: faker.datatype.uuid(),
      from: ACTIVE_ACCOUNT_ADDRESS,
    })

    const hash1 = faker.datatype.uuid()
    const hash2 = faker.datatype.uuid()

    return finishExpectSagaSilentNonTerminating(
      expectSaga(transactionWatcher, { apolloClient: mockApolloClient })
        .withState({
          transactions: {
            byChainId: {
              [UniverseChainId.Mainnet]: {
                '0': approveTxDetailsPending,
              },
            },
          },
          wallet: { activeAccountAddress: ACTIVE_ACCOUNT_ADDRESS },
          userSettings: { isTestnetModeEnabled: false },
        })
        .provide([
          [call(getProvider, UniverseChainId.Mainnet), mockProvider],
          [call(getProviderManager), mockProviderManager],
        ])
        .fork(watchTransaction, {
          transaction: approveTxDetailsPending,
          apolloClient: mockApolloClient,
        })
        .dispatch(addTransaction({ ...approveTxDetailsPending, hash: hash1 }))
        .fork(watchTransaction, {
          transaction: { ...approveTxDetailsPending, hash: hash1 },
          apolloClient: mockApolloClient,
        })
        .dispatch(updateTransaction({ ...approveTxDetailsPending, hash: hash2 }))
        .fork(watchTransaction, {
          transaction: { ...approveTxDetailsPending, hash: hash2 },
          apolloClient: mockApolloClient,
        }),
      DEFAULT_EXPECT_SAGA_TIMEOUT_MS,
    )
  })
})

describe(watchTransaction, () => {
  let dateNowSpy: jest.SpyInstance
  beforeAll(() => {
    dateNowSpy = jest.spyOn(Date, 'now').mockImplementation(() => txReceipt.confirmedTime)
  })
  afterAll(() => {
    dateNowSpy?.mockRestore()
  })

  const { chainId, id, from, options } = txDetailsPending

  it('Finalizes successful transaction', () => {
    const receiptProvider = {
      waitForTransaction: jest.fn(() => ethersTxReceipt),
    }
    return finishExpectSagaSilent(
      expectSaga(watchTransaction, {
        transaction: txDetailsPending,
        apolloClient: mockApolloClient,
      })
        .withState({
          wallet: { activeAccountAddress: ACTIVE_ACCOUNT_ADDRESS },
          userSettings: { isTestnetModeEnabled: false },
        })
        .provide([[call(getProvider, chainId), receiptProvider]])
        .put(finalizeTransaction(finalizedTxAction.payload)),
    )
  })

  it('Cancels transaction', () => {
    const receiptProvider = {
      waitForTransaction: jest.fn(async () => {
        await sleep(1000)
        return null
      }),
    }
    const cancelRequest = { to: from, from, value: '0x0' }
    return finishExpectSagaSilent(
      expectSaga(watchTransaction, {
        transaction: txDetailsPending,
        apolloClient: mockApolloClient,
      })
        .withState({
          wallet: { activeAccountAddress: ACTIVE_ACCOUNT_ADDRESS },
          userSettings: { isTestnetModeEnabled: false },
        })
        .provide([
          [call(getProvider, chainId), receiptProvider],
          [call(attemptCancelTransaction, txDetailsPending, cancelRequest), true],
        ])
        .dispatch(cancelTransaction({ chainId, id, address: from, cancelRequest }))
        .call(attemptCancelTransaction, txDetailsPending, cancelRequest),
    )
  })

  it('Invalidates stale transaction when another transaction with same nonce is finalized', () => {
    const receiptProvider = {
      waitForTransaction: jest.fn(async () => {
        await sleep(1000)
        return null
      }),
    }

    return finishExpectSagaSilent(
      expectSaga(watchTransaction, {
        transaction: txDetailsPending,
        apolloClient: mockApolloClient,
      })
        .withState({
          wallet: { activeAccountAddress: ACTIVE_ACCOUNT_ADDRESS },
          userSettings: { isTestnetModeEnabled: false },
        })
        .provide([
          [call(getProvider, chainId), receiptProvider],
          [call(waitForSameNonceFinalized, chainId, id, options.request.nonce), true],
        ])
        .call(deleteTransaction, txDetailsPending)
        .dispatch(transactionActions.deleteTransaction({ address: from, id, chainId })),
    )
  })

  it('Invalidates stale transaction when bridge send is confirmed with same nonce', () => {
    const receiptProvider = {
      waitForTransaction: jest.fn(async () => {
        await sleep(1000)
        return null
      }),
    }

    return finishExpectSagaSilent(
      expectSaga(watchTransaction, {
        transaction: txDetailsPending,
        apolloClient: mockApolloClient,
      })
        .withState({
          wallet: { activeAccountAddress: ACTIVE_ACCOUNT_ADDRESS },
          userSettings: { isTestnetModeEnabled: false },
        })
        .provide([
          [call(getProvider, chainId), receiptProvider],
          [call(waitForBridgeSendCompleted, chainId, id, options.request.nonce), true],
        ])
        .call(deleteTransaction, txDetailsPending)
        .dispatch(transactionActions.deleteTransaction({ address: from, id, chainId })),
    )
  })

  it('Logs timeout event without when transaction is pending for too long', () => {
    const receiptProvider = {
      waitForTransaction: jest.fn(async () => {
        await sleep(1000)
        return null
      }),
    }

    const transaction = {
      ...txDetailsPending,
      options: { ...txDetailsPending.options, timeoutTimestampMs: Date.now() },
      hash: undefined, // use undefined so the call to checkIfTransactionInvalidated returns false
    }

    return finishExpectSagaSilent(
      expectSaga(watchTransaction, {
        transaction,
        apolloClient: mockApolloClient,
      })
        .withState({
          wallet: { activeAccountAddress: ACTIVE_ACCOUNT_ADDRESS },
          userSettings: { isTestnetModeEnabled: false },
        })
        .provide([
          [call(getProvider, chainId), receiptProvider],
          [call(logTransactionTimeout, transaction), undefined],
        ])
        .call(logTransactionTimeout, transaction),
    )
  })
})

describe(watchFiatOnRampTransaction, () => {
  it('removes transactions on 404 when stale', () => {
    const staleTx = { ...txDetailsPending, status: TransactionStatus.Unknown }
    return finishExpectSagaSilent(
      expectSaga(watchFiatOnRampTransaction, txDetailsPending)
        .provide([
          [call(fetchFORTransaction, txDetailsPending, false, null), staleTx],
          [matchers.call.fn(sendAnalyticsEvent), undefined],
          [matchers.select(selectActiveAccountAddress), null],
        ])
        .put(
          transactionActions.deleteTransaction({
            address: staleTx.from,
            id: staleTx.id,
            chainId: staleTx.chainId,
          }),
        )
        // watcher should stop tracking
        .not.call.fn(sleep),
    )
  })

  it('keeps a transaction on 404 when not yet stale', () => {
    const tx = { ...txDetailsPending, addedTime: Date.now() }
    const confirmedTx = { ...tx, status: TransactionStatus.Success }

    let fetchCalledCount = 0

    return finishExpectSagaSilent(
      expectSaga(watchFiatOnRampTransaction, tx)
        .provide([
          {
            call(effect): TransactionDetails | undefined {
              if (effect.fn === fetchFORTransaction) {
                switch (fetchCalledCount++) {
                  case 0:
                  case 1:
                    // return same tx twice, but upsert should only be called once
                    return tx
                  case 2:
                    return confirmedTx
                }
              }
              return undefined
            },
          },
          [delay(PollingInterval.Fast), Promise.resolve(() => undefined)],
          [matchers.select(selectActiveAccountAddress), null],
        ])
        .delay(PollingInterval.Fast)
        // only called once
        .put(transactionActions.upsertFiatOnRampTransaction(confirmedTx)),
    )
  })

  it('keeps a transaction on 404 when not yet stale, when fetch is forced', () => {
    const tx = { ...txDetailsPending, addedTime: Date.now() }
    const confirmedTx = { ...tx, status: TransactionStatus.Success }

    let fetchCalledCount = 0

    return finishExpectSagaSilent(
      expectSaga(watchFiatOnRampTransaction, tx)
        .provide([
          {
            call(effect): TransactionDetails | undefined {
              if (effect.fn === fetchFORTransaction) {
                switch (fetchCalledCount++) {
                  case 0:
                  case 1:
                    // return same tx twice, but upsert should only be called once
                    return tx
                  case 2:
                    return confirmedTx
                }
              }
              return undefined
            },
          },
          [matchers.select(selectActiveAccountAddress), null],
        ])
        .dispatch(forceFetchFiatOnRampTransactions())
        .dispatch(forceFetchFiatOnRampTransactions())
        .dispatch(forceFetchFiatOnRampTransactions())
        // only called once
        .put(transactionActions.upsertFiatOnRampTransaction(confirmedTx)),
    )
  })

  it('updates a transactions on success network request', () => {
    const confirmedTx = { ...txDetailsPending, status: TransactionStatus.Success }
    return finishExpectSaga(
      expectSaga(watchFiatOnRampTransaction, txDetailsPending)
        .provide([
          [call(fetchFORTransaction, txDetailsPending, false, null), confirmedTx],
          [matchers.call.fn(sendAnalyticsEvent), undefined],
          [matchers.select(selectActiveAccountAddress), null],
        ])
        .put(transactionActions.upsertFiatOnRampTransaction(confirmedTx))
        .not.call.fn(sleep),
    )
  })
})

describe(checkIfTransactionInvalidated, () => {
  const mockProvider = {
    getTransaction: jest.fn(),
    getTransactionCount: jest.fn(),
  }
  const provider = mockProvider as unknown as providers.Provider
  const tx = {
    ...txDetailsPending,
    hash: '0x123',
    options: { ...txDetailsPending.options, request: { ...txDetailsPending.options.request, nonce: 5 } },
  }
  const requestNonce = 5

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns false if transaction has no nonce', () => {
    const txWithoutNonce = { ...tx, options: { ...tx.options, request: { ...tx.options.request, nonce: undefined } } }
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
    mockProvider.getTransaction.mockResolvedValueOnce({ hash: tx.hash }) // Mock a valid transaction object
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, tx, provider)
        .provide([[call([provider, provider.getTransaction], tx.hash), { hash: tx.hash }]])
        .returns(false),
    )
  })

  it('returns true if provider does not find transaction and it was not submitted via private rpc', () => {
    const txPublic = { ...tx, options: { ...tx.options, submitViaPrivateRpc: false } }
    mockProvider.getTransaction.mockResolvedValueOnce(null)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPublic, provider)
        .provide([[call([provider, provider.getTransaction], tx.hash), null]])
        .returns(true),
    )
  })

  it('returns true if provider does not find transaction, submitted via private rpc, and nextNonce > requestNonce', () => {
    const txPrivate = { ...tx, options: { ...tx.options, submitViaPrivateRpc: true } }
    const nextNonce = requestNonce + 1
    mockProvider.getTransaction.mockResolvedValueOnce(null)
    mockProvider.getTransactionCount.mockResolvedValueOnce(nextNonce)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPrivate, provider)
        .provide([
          [call([provider, provider.getTransaction], txPrivate.hash), null],
          [call([provider, provider.getTransactionCount], txPrivate.from), nextNonce],
        ])
        .returns(true),
    )
  })

  it('returns false if provider does not find transaction, submitted via private rpc, and nextNonce <= requestNonce', () => {
    const txPrivate = { ...tx, options: { ...tx.options, submitViaPrivateRpc: true } }
    const nextNonce = requestNonce // Test with equal nonce
    mockProvider.getTransaction.mockResolvedValueOnce(null)
    mockProvider.getTransactionCount.mockResolvedValueOnce(nextNonce)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPrivate, provider)
        .provide([
          [call([provider, provider.getTransaction], txPrivate.hash), null],
          [call([provider, provider.getTransactionCount], txPrivate.from), nextNonce],
        ])
        .returns(false),
    )
  })

  it('returns false if provider does not find transaction, submitted via private rpc, and nextNonce < requestNonce', () => {
    const txPrivate = { ...tx, options: { ...tx.options, submitViaPrivateRpc: true } }
    const nextNonce = requestNonce - 1 // Test with lower nonce
    mockProvider.getTransaction.mockResolvedValueOnce(null)
    mockProvider.getTransactionCount.mockResolvedValueOnce(nextNonce)
    return finishExpectSagaSilent(
      expectSaga(checkIfTransactionInvalidated, txPrivate, provider)
        .provide([
          [call([provider, provider.getTransaction], txPrivate.hash), null],
          [call([provider, provider.getTransactionCount], txPrivate.from), nextNonce],
        ])
        .returns(false),
    )
  })
})

describe('SWAP_STATUS_TO_TX_STATUS (bridge swap status mapping)', () => {
  it('maps NOT_FOUND to TransactionStatus.Unknown so bridge polling stops and UI shows unknown', () => {
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.NOT_FOUND]).toBe(TransactionStatus.Unknown)
  })

  it('maps all finalized bridge swap statuses to a non-pending transaction status', () => {
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.SUCCESS]).toBe(TransactionStatus.Success)
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.FAILED]).toBe(TransactionStatus.Failed)
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.EXPIRED]).toBe(TransactionStatus.Expired)
    expect(SWAP_STATUS_TO_TX_STATUS[SwapStatus.PENDING]).toBe(TransactionStatus.Pending)
  })
})
