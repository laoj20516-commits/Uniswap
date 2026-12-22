import { runSaga, type RunSagaOptions, type Task } from 'redux-saga'
import { delay, fork } from 'typed-redux-saga'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { ProviderManager } from 'wallet/src/features/providers/ProviderManager'
import {
  getOnChainTransactionWatchTaskForTests,
  registerOnChainTransactionWatchTask,
} from 'wallet/src/features/transactions/onChainTransactionWatchRegistry'
import { createRunSagaOptions } from 'wallet/src/test/saga/createRunSagaOptions'

/** Minimal manager shape used by production `getProvider` (see `ProviderManager.getProvider`). */
export type OnChainWatchTestProviderManager = Pick<ProviderManager, 'getProvider'>

/**
 * `runSaga` options for `startOnChainTransactionWatch` integration tests.
 * Injects `providers` saga context (same path as production `getProvider` → `getProviderManager`).
 */
export function createOnChainWatchRunSagaOptions(
  providers: OnChainWatchTestProviderManager,
): RunSagaOptions<unknown, unknown> {
  return {
    ...createRunSagaOptions(),
    context: { providers },
  }
}

export type BlockingOnChainWatchForkHandle = {
  /** Root `runSaga` task — call `.cancel()` in test `afterEach` if needed. */
  root: Task
  /** Fork registered in the on-chain watch registry. */
  registered: Task
}

/**
 * Registers a long-running redux-saga fork in the on-chain watch registry (real `Task`, not a stub).
 * Use with {@link resetOnChainTransactionWatchRegistryForTests} to assert cancel + clear behavior.
 */
export async function startBlockingOnChainWatchForkForTest(params: {
  from: string
  chainId: UniverseChainId
  id: string
}): Promise<BlockingOnChainWatchForkHandle> {
  let registered: Task | undefined

  const root = runSaga(createRunSagaOptions(), function* holdRegistryEntry() {
    const forked = yield* fork(function* idle() {
      yield* delay(1_000_000)
    })
    if (!forked) {
      throw new Error('startBlockingOnChainWatchForkForTest: fork returned no task')
    }
    registered = forked
    registerOnChainTransactionWatchTask(params.from, params.chainId, params.id, forked)
    yield* delay(1_000_000)
  })

  await new Promise<void>((resolve) => setImmediate(resolve))

  const fromRegistry = getOnChainTransactionWatchTaskForTests(
    params.from,
    params.chainId,
    params.id,
  )
  if (!registered || !fromRegistry) {
    root.cancel()
    throw new Error('startBlockingOnChainWatchForkForTest: fork was not registered')
  }

  return { root, registered: fromRegistry }
}
