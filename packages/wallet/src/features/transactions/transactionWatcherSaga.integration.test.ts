import 'wallet/src/features/transactions/transactionWatcherSaga.testSetup'

import { runSaga } from 'redux-saga'
import { cancel, delay as delayEffect, fork } from 'redux-saga/effects'
import {
  getOnChainTransactionWatchRegistrySizeForTests,
  getOnChainTransactionWatchTaskForTests,
} from 'wallet/src/features/transactions/transactionWatcherLifecycle'
import {
  RECEIPT_POLL_INTERVAL_MS,
  RECEIPT_POLL_MAX_BACKOFF_MS,
  RECEIPT_POLL_MAX_CONSECUTIVE_ERRORS,
  getReceiptPollErrorBackoffMs,
  pollForReceipt,
  startOnChainTransactionWatch,
} from 'wallet/src/features/transactions/transactionWatcherSaga'
import {
  blockWatchTransactionReceiptPoll,
  mockApolloClient,
  txDetailsPending,
} from 'wallet/src/features/transactions/transactionWatcherSaga.testSetup'
import { createTxFailingReceiptPollProvider, getTxProvidersMocks } from 'wallet/src/test/mocks'
import {
  createOnChainWatchRunSagaOptions,
  createRunSagaOptions,
  resetOnChainTransactionWatchRegistryForTests,
} from 'wallet/src/test/saga'

describe('getReceiptPollErrorBackoffMs', () => {
  it('should double interval per consecutive error up to the cap', () => {
    expect(getReceiptPollErrorBackoffMs(1)).toBe(RECEIPT_POLL_INTERVAL_MS)
    expect(getReceiptPollErrorBackoffMs(2)).toBe(RECEIPT_POLL_INTERVAL_MS * 2)
    expect(getReceiptPollErrorBackoffMs(3)).toBe(RECEIPT_POLL_INTERVAL_MS * 4)
    const cappedAttempt =
      Math.ceil(Math.log2(RECEIPT_POLL_MAX_BACKOFF_MS / RECEIPT_POLL_INTERVAL_MS)) + 1
    expect(getReceiptPollErrorBackoffMs(cappedAttempt)).toBe(RECEIPT_POLL_MAX_BACKOFF_MS)
  })
})

describe('pollForReceipt integration', () => {
  const hash = '0xdeadbeef'
  const rpcError = new Error('rpc unavailable')

  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should throw after max consecutive RPC failures', async () => {
    const provider = createTxFailingReceiptPollProvider(rpcError)
    const getReceiptSpy = jest.spyOn(provider, 'getTransactionReceipt')
    const taskErrors: unknown[] = []

    const sagaPromise = runSaga(
      createRunSagaOptions((error) => taskErrors.push(error)),
      pollForReceipt,
      hash,
      provider,
    ).toPromise()

    // Attach before advancing timers so rejection is never "unhandled" (Node PromiseRejectionHandledWarning).
    const sagaOutcome = sagaPromise.then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error }),
    )

    await jest.runAllTimersAsync()
    const result = await sagaOutcome

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBe(rpcError)
      expect((result.error as Error).message).toBe('rpc unavailable')
    }
    expect(getReceiptSpy).toHaveBeenCalledTimes(RECEIPT_POLL_MAX_CONSECUTIVE_ERRORS)
    expect(taskErrors[0]).toBe(rpcError)
    getReceiptSpy.mockRestore()
  })

  it('should not poll again after cancel during error backoff', async () => {
    const provider = createTxFailingReceiptPollProvider(rpcError)
    const getReceiptSpy = jest.spyOn(provider, 'getTransactionReceipt')

    const promise = runSaga(createRunSagaOptions(), function* runPollAndCancel() {
      const pollTask = yield fork(pollForReceipt, hash, provider)
      yield delayEffect(0)
      yield cancel(pollTask)
    }).toPromise()

    await jest.runOnlyPendingTimersAsync()
    await promise

    expect(getReceiptSpy).toHaveBeenCalledTimes(1)

    await jest.runAllTimersAsync()
    expect(getReceiptSpy).toHaveBeenCalledTimes(1)
    getReceiptSpy.mockRestore()
  })
})

describe('startOnChainTransactionWatch registry integration', () => {
  const { mockProvider, mockProviderManager } = getTxProvidersMocks()

  beforeEach(() => {
    resetOnChainTransactionWatchRegistryForTests()
    blockWatchTransactionReceiptPoll(mockProvider)
  })

  afterEach(async () => {
    resetOnChainTransactionWatchRegistryForTests()
    await new Promise<void>((resolve) => setImmediate(resolve))
  })

  it('should keep at most one active watcher per (from, chainId, id)', async () => {
    const { from, chainId, id } = txDetailsPending
    const watchParams = {
      transaction: txDetailsPending,
      apolloClient: mockApolloClient,
    }
    const runOptions = createOnChainWatchRunSagaOptions(mockProviderManager)

    // Do not await `toPromise()` until after dedup: redux-saga resolves the root task promise only
    // when forked `watchTransaction` finishes (see redux-saga `Task#toPromise`).
    const firstRun = runSaga(runOptions, startOnChainTransactionWatch, watchParams)
    await new Promise<void>((resolve) => setImmediate(resolve))

    const first = getOnChainTransactionWatchTaskForTests(from, chainId, id)
    expect(first?.isRunning()).toBe(true)
    expect(getOnChainTransactionWatchRegistrySizeForTests()).toBe(1)

    const secondRun = runSaga(runOptions, startOnChainTransactionWatch, watchParams)
    await new Promise<void>((resolve) => setImmediate(resolve))

    expect(first?.isCancelled()).toBe(true)
    const second = getOnChainTransactionWatchTaskForTests(from, chainId, id)
    expect(second?.isRunning()).toBe(true)
    expect(second).not.toBe(first)
    expect(getOnChainTransactionWatchRegistrySizeForTests()).toBe(1)

    resetOnChainTransactionWatchRegistryForTests()
    await Promise.all([
      firstRun.toPromise().catch(() => undefined),
      secondRun.toPromise().catch(() => undefined),
    ])
  })
})
