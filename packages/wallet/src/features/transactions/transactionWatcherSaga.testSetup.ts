jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
  sendAppsFlyerEvent: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('uniswap/src/features/portfolio/portfolioUpdates/refetchGQLQueriesSaga', () => ({
  refetchGQLQueries: jest.fn(function* refetchGQLQueries() {}),
}))

import type { ApolloClient, NormalizedCacheObject } from '@apollo/client'
import { call } from '@redux-saga/core/effects'
import * as matchers from 'redux-saga-test-plan/matchers'
import { refetchGQLQueries } from 'uniswap/src/features/portfolio/portfolioUpdates/refetchGQLQueriesSaga'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import {
  TransactionDetails,
  TransactionStatus,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import {
  approveTransactionInfo,
  fiatPurchaseTransactionInfo,
  getTxFixtures,
  transactionDetails,
} from 'uniswap/src/test/fixtures'
import { mockApolloClient } from 'uniswap/src/test/mocks'
import {
  startOnChainTransactionWatch,
  waitForRemoteUpdate,
} from 'wallet/src/features/transactions/transactionWatcherSaga'
import { getProvider } from 'wallet/src/features/wallet/context'
import {
  finishExpectSaga as finishExpectSagaBase,
  finishExpectSagaSilent as finishExpectSagaSilentBase,
  TRANSACTION_WATCHER_EXPECT_SAGA_TIMEOUT_MS,
} from 'wallet/src/test/expectSagaTest'
import { getTxProvidersMocks } from 'wallet/src/test/mocks'
export { mockApolloClient }

export const ACTIVE_ACCOUNT_ADDRESS = '0x000000000000000000000000000000000000000001'

export type StartOnChainTransactionWatchParams = {
  transaction: TransactionDetails
  apolloClient: ApolloClient<NormalizedCacheObject>
}

export function parseStartOnChainTransactionWatchParams(
  args: unknown,
): StartOnChainTransactionWatchParams | undefined {
  if (!args || typeof args !== 'object') {
    return undefined
  }
  const record = args as Record<string, unknown>
  if (!('transaction' in record) || !('apolloClient' in record)) {
    return undefined
  }
  if (typeof record.transaction !== 'object' || record.transaction === null) {
    return undefined
  }
  return {
    transaction: record.transaction as TransactionDetails,
    apolloClient: record.apolloClient as ApolloClient<NormalizedCacheObject>,
  }
}

type ExpectSagaCallProvideNext = () => unknown

export function createCaptureStartOnChainWatchCallProvider(
  onCapture: (params: StartOnChainTransactionWatchParams) => void,
): {
  call(
    effect: { fn?: unknown; args?: readonly unknown[] },
    next: ExpectSagaCallProvideNext,
  ): unknown
} {
  return {
    call(effect, next): unknown {
      const params = parseStartOnChainTransactionWatchParams(effect.args?.[0])
      if (effect.fn === startOnChainTransactionWatch && params) {
        onCapture(params)
        return undefined
      }
      return next()
    },
  }
}

export {
  createRunSagaOptions,
  resetOnChainTransactionWatchRegistryForTests,
  startBlockingOnChainWatchForkForTest,
  type BlockingOnChainWatchForkHandle,
} from 'wallet/src/test/saga'

export const { ethersTxReceipt, txReceipt, finalizedTxAction, txDetailsPending } = getTxFixtures(
  transactionDetails({
    typeInfo: approveTransactionInfo(),
    status: TransactionStatus.Pending,
    from: ACTIVE_ACCOUNT_ADDRESS,
  }),
)

export const { txDetailsPending: fiatOnRampTxPending } = getTxFixtures(
  transactionDetails({ typeInfo: fiatPurchaseTransactionInfo() }),
)

export const finishExpectSagaSilent = (
  chain: Parameters<typeof finishExpectSagaSilentBase>[0],
  timeoutMs: number = TRANSACTION_WATCHER_EXPECT_SAGA_TIMEOUT_MS,
): ReturnType<typeof finishExpectSagaSilentBase> => finishExpectSagaSilentBase(chain, timeoutMs)

export const finishExpectSaga = (
  chain: Parameters<typeof finishExpectSagaBase>[0],
  timeoutMs: number = TRANSACTION_WATCHER_EXPECT_SAGA_TIMEOUT_MS,
): ReturnType<typeof finishExpectSagaBase> => finishExpectSagaBase(chain, timeoutMs)

export type WatchTransactionProvideOptions = {
  /**
   * When true, `waitForRemoteUpdate` never resolves so cancel / invalidate / timeout
   * branches can win the race (immediate `undefined` would end the race too early).
   */
  blockRemoteUpdate?: boolean
}

/**
 * Keeps forked `watchTransaction` alive under `runSaga` (production: `waitForRemoteUpdate` → `waitForReceipt`
 * → `provider.waitForTransaction`). Pair with {@link createOnChainWatchRunSagaOptions} for registry tests.
 * expectSaga equivalent: `buildWatchTransactionProvides(..., { blockRemoteUpdate: true })`.
 */
export function blockWatchTransactionReceiptPoll(
  mockProvider: ReturnType<typeof getTxProvidersMocks>['mockProvider'],
): void {
  mockProvider.waitForTransaction = jest.fn(() => new Promise<never>(() => {}))
}

export type WatchTransactionProvider =
  | [ReturnType<typeof call>, unknown]
  | [ReturnType<typeof matchers.call.fn>, unknown]

export function buildWatchTransactionProvides(
  transaction: TransactionDetails,
  mockProvider: ReturnType<typeof getTxProvidersMocks>['mockProvider'],
  remoteUpdateResult?: unknown,
  options?: WatchTransactionProvideOptions,
): WatchTransactionProvider[] {
  const provides: WatchTransactionProvider[] = [
    [call(getProvider, transaction.chainId), mockProvider],
    [matchers.call.fn(sendAnalyticsEvent), undefined],
    [matchers.call.fn(refetchGQLQueries), undefined],
  ]

  if (options?.blockRemoteUpdate) {
    provides.push([
      matchers.call.fn(waitForRemoteUpdate),
      new Promise(() => {
        /* never resolves — keeps race open */
      }),
    ])
  } else if (remoteUpdateResult !== undefined) {
    provides.push([matchers.call.fn(waitForRemoteUpdate), remoteUpdateResult])
  }

  return provides
}
