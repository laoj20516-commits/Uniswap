import { PERMIT2_FLOW_PRECONDITION_MESSAGES } from 'utils/permit2FlowErrors'

type FlowOutcome = 'pending' | 'ok' | 'fail'

function createFlowStartTimeoutError(): Error {
  return new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.FLOW_START_TIMEOUT)
}

/**
 * Wait until `settled` fulfills or `ms` elapses.
 * Uses resolve-only signaling + clearTimeout (never Promise.race + reject), so a late timer
 * cannot create an unhandled rejection after the other side already won.
 */
function raceSettledOrDelay(settled: Promise<unknown>, ms: number): Promise<'settled' | 'timeout'> {
  return new Promise<'settled' | 'timeout'>((resolve) => {
    let done = false
    const finish = (result: 'settled' | 'timeout'): void => {
      if (done) {
        return
      }
      done = true
      resolve(result)
    }

    const timeoutId = setTimeout(() => {
      finish('timeout')
    }, ms)

    void settled.then(
      () => {
        clearTimeout(timeoutId)
        finish('settled')
      },
      () => {
        clearTimeout(timeoutId)
        finish('settled')
      },
    )
  })
}

/**
 * Race `start()` against a wall timeout. If the timeout fires while `start()` is still pending
 * (common when EIP-712 already returned but POST /permit2/submit is slow), wait briefly for the
 * in-flight promise instead of surfacing a false "signature timeout".
 */
export async function racePermitFlowStartWithTimeout<T>(
  start: () => Promise<T>,
  timeoutMs: number,
  submitGraceMs: number,
): Promise<T> {
  const state: { outcome: FlowOutcome; error: unknown; value?: T } = {
    outcome: 'pending',
    error: undefined,
  }

  /** Read latest outcome after async gaps — avoids TS2367 stale narrowing on `state.outcome`. */
  const readOutcome = (): FlowOutcome => state.outcome

  // Always fulfill so callers never see an unhandled rejection from `start()` itself;
  // failures are rethrown after the race/grace decision below.
  const flowPromise = Promise.resolve()
    .then(() => start())
    .then(
      (value: T) => {
        state.outcome = 'ok'
        state.value = value
      },
      (err: unknown) => {
        state.outcome = 'fail'
        state.error = err
      },
    )

  const finishOk = (): T => {
    // `start()` resolved; value may be undefined for Promise<void>-like callers.
    return state.value as T
  }

  const first = await raceSettledOrDelay(flowPromise, timeoutMs)
  if (first === 'settled') {
    if (readOutcome() === 'fail') {
      throw state.error
    }
    return finishOk()
  }

  // Wall clock hit while still in flight — allow a short grace for backend submit.
  const outcomeAfterWallTimeout = readOutcome()
  if (outcomeAfterWallTimeout === 'ok') {
    return finishOk()
  }
  if (outcomeAfterWallTimeout === 'fail') {
    throw state.error
  }

  const afterGrace = await raceSettledOrDelay(flowPromise, submitGraceMs)
  const outcomeAfterGrace = readOutcome()
  if (afterGrace === 'settled') {
    if (outcomeAfterGrace === 'fail') {
      throw state.error
    }
    return finishOk()
  }

  if (outcomeAfterGrace === 'ok') {
    return finishOk()
  }
  if (outcomeAfterGrace === 'fail') {
    throw state.error
  }

  throw createFlowStartTimeoutError()
}
