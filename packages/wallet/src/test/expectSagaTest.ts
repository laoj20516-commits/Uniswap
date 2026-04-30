/**
 * redux-saga-test-plan races saga completion against `delay(DEFAULT_TIMEOUT)` inside `scheduleStop`.
 * When the saga wins first, that `setTimeout` is not cancelled → open handles / Jest "did not exit".
 *
 * We call `.run({ timeout: undefined })` so the library does not schedule that timer, and enforce the
 * same wall-clock limit with an outer `Promise.race` + `clearTimeout` in `finally` (cancellable).
 */

export const sagaExpectSilentNoTimeout = {
  silenceTimeout: true,
  timeout: undefined,
} as const

export const sagaRunNoTimeout = {
  timeout: undefined,
} as const

/** Same default as `redux-saga-test-plan` `expectSaga.DEFAULT_TIMEOUT` (250). */
export const DEFAULT_EXPECT_SAGA_TIMEOUT_MS = 250

/** Longer bound for `createAccounts` integration-style saga tests (`jest.setTimeout(10000)`). */
export const CREATE_ACCOUNTS_SAGA_TIMEOUT_MS = 10_000

/** `transactionWatcherSaga` tests mock `waitForTransaction` with `sleep(1000)`; multiple forks need >250ms. */
export const TRANSACTION_WATCHER_EXPECT_SAGA_TIMEOUT_MS = 10_000

async function raceRunWithCancellableTimeout<T>(
  run: () => Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return run()
  }
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs)
  })
  try {
    return await Promise.race([run(), timeoutPromise])
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
    }
  }
}

export async function finishExpectSagaSilent<T>(
  chain: { run: (o: typeof sagaExpectSilentNoTimeout) => Promise<T> },
  timeoutMs: number = DEFAULT_EXPECT_SAGA_TIMEOUT_MS,
): Promise<T> {
  return raceRunWithCancellableTimeout(
    () => chain.run(sagaExpectSilentNoTimeout),
    timeoutMs,
    `expectSaga silentRun exceeded ${timeoutMs}ms`,
  )
}

export async function finishExpectSaga<T>(
  chain: { run: (o: typeof sagaRunNoTimeout) => Promise<T> },
  timeoutMs: number = DEFAULT_EXPECT_SAGA_TIMEOUT_MS,
): Promise<T> {
  return raceRunWithCancellableTimeout(
    () => chain.run(sagaRunNoTimeout),
    timeoutMs,
    `expectSaga run exceeded ${timeoutMs}ms`,
  )
}

/**
 * 与 {@link finishExpectSaga} 相同，但在运行期间临时屏蔽 redux-saga 根任务失败时的默认 `console.error`
 *（`onError` / logError）。用于 `.throws(...)` + `throwError(...)` 等**故意**让根 saga 失败的用例。
 * 不修改全局 Jest setup；其它测试的 console.error 不受影响。
 */
export async function finishExpectSagaWithExpectedRootFailure<T>(
  chain: { run: (o: typeof sagaRunNoTimeout) => Promise<T> },
  timeoutMs: number = DEFAULT_EXPECT_SAGA_TIMEOUT_MS,
): Promise<T> {
  /* eslint-disable no-console -- test helper intentionally wraps console.error to filter redux-saga noise */
  const originalConsoleError = console.error.bind(console)
  const spy = jest.spyOn(console, 'error').mockImplementation((first, ...rest): void => {
    if (typeof first === 'string' && first.includes('The above error occurred in task')) {
      return
    }
    if (
      first instanceof Error &&
      typeof first.stack === 'string' &&
      first.stack.includes('redux-saga-test-plan')
    ) {
      return
    }
    originalConsoleError(first, ...rest)
  })
  try {
    return await finishExpectSaga(chain, timeoutMs)
  } finally {
    spy.mockRestore()
  }
  /* eslint-enable no-console */
}

/**
 * For root sagas that never return (`while (true)` + `take`, etc.). `finishExpectSaga*` with
 * `timeout: undefined` waits forever; the library must time out and cancel the main task.
 *
 * Uses redux-saga-test-plan's internal `delay(timeoutMs)` race. If the saga **finishes** before
 * that fires, a pending timer may remain (open-handle risk); for non-terminating roots the timer
 * always wins, so this is the appropriate helper.
 */
export async function finishExpectSagaSilentNonTerminating<T>(
  chain: { run: (o: { silenceTimeout: true; timeout: number }) => Promise<T> },
  timeoutMs: number = DEFAULT_EXPECT_SAGA_TIMEOUT_MS,
): Promise<T> {
  return chain.run({ silenceTimeout: true, timeout: timeoutMs })
}
