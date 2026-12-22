/**
 * Bounded RPC / service deadlines (SOR `await-timeout` + routing-api lambda timeout parity).
 *
 * Timers alone are not enough: under event-loop starvation `setTimeout(budget)` can fire
 * after a slower peer already settled, so `Promise.race` returns the late value. Production
 * Trading API / approval paths must still fail the budget — enforce with `performance.now()`
 * after the race (frontend axios is 10s; see getQuoteRequestDeadlineMs / approvalConfig).
 */

/**
 * Bounded deadline for Promise.race.
 * Always attach a no-op catch: if the timer fires before/after race settles, Node must not
 * treat it as unhandledRejection (Winston + graceful previously exited the Playwright backend).
 */
export function createTimeoutPromise(
  timeoutMs: number,
  message: string,
): { promise: Promise<never>; cleanup: () => void } {
  let timeoutId: NodeJS.Timeout | null = null
  const promise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(message))
    }, timeoutMs)
    timeoutId.unref?.()
  })
  void promise.catch(() => undefined)
  const cleanup = (): void => {
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
  }
  return { promise, cleanup }
}

/**
 * Race `operation` against a timer, then reject if wall-clock budget was already exceeded
 * when the winner settled (timer slip under load).
 *
 * @param options.onDeadline — run once when the budget is exceeded (timer or wall-clock).
 *   Used by AlphaRouter to abort subgraph axios + destroy hung JsonRpcProviders without
 *   awaiting those cleanups (must not block Anvil gate release).
 */
export async function raceAgainstDeadline<T>(
  operation: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
  options?: { onDeadline?: () => void },
): Promise<T> {
  const budgetMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 0
  const deadlineAt = performance.now() + budgetMs
  const { promise: timeoutPromise, cleanup } = createTimeoutPromise(budgetMs, timeoutMessage)
  // If the race loses to timeout, the underlying eth_call may still settle later.
  // Swallow late rejection so Winston/Jest do not see unhandledRejection.
  void operation.then(
    () => undefined,
    () => undefined,
  )
  try {
    const value = await Promise.race([operation, timeoutPromise])
    if (performance.now() >= deadlineAt) {
      throw new Error(timeoutMessage)
    }
    return value
  } catch (error) {
    if (error instanceof Error && error.message === timeoutMessage) {
      options?.onDeadline?.()
    }
    throw error
  } finally {
    cleanup()
  }
}

export async function withRpcOperationTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  operationName: string,
): Promise<T> {
  // Callers that own a cached provider (withQuoteRpcFallback) must destroy that URL on
  // retryable timeout so sockets/listeners do not accumulate (ethers v5 has no AbortSignal).
  return raceAgainstDeadline(operation, timeoutMs, `${operationName} timeout`)
}

/** Hard ceiling for a Trading API handler (frontend axios deadline is 10s). */
export async function withServiceDeadline<T>(
  operation: () => Promise<T>,
  deadlineMs: number,
  serviceName: string,
): Promise<T> {
  const work = Promise.resolve().then(() => operation())
  return raceAgainstDeadline(work, deadlineMs, `${serviceName} request deadline exceeded`)
}
