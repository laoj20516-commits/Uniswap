import { recordE2eTraceSpan } from 'tracing/e2eTraceCollector'
import { TraceContext } from 'tracing/types'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

/**
 * Zone.js patches timers and the microtask queue; in Jest that often leaves active handles and triggers
 * "A worker process has failed to exit gracefully". Production / Cypress / browser builds still load it.
 */
const shouldLoadZoneJs = typeof process === 'undefined' || !isUnitTestRuntime()

if (shouldLoadZoneJs) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- conditional CJS side effect; avoids zone in Jest
  require('zone.js')
  // @ts-expect-error Avoid logging unhandled errors - they're already logged by the browser and Sentry.
  Zone[Zone.__symbol__('ignoreConsoleErrorUncaughtError')] = true
}

declare global {
  interface Zone {
    get(key: 'trace'): TraceCallbackContext['child'] | undefined
  }
}

// Provides performance and timing related methods to trace callbacks.
interface TraceCallbackContext {
  /** Traces the callback as a child of the active trace. */
  child<T>(context: TraceContext, callback: TraceCallback<T>): Promise<T>

  /** The elapsed time (in ms) since this trace was started. This mirrors `performance.now()`. */
  now(): number
}
type TraceCallback<T> = (options: TraceCallbackContext) => Promise<T>

type ZoneWithTrace = {
  current: { get(key: 'trace'): TraceCallbackContext['child'] | undefined }
}

function getZoneGlobal(): ZoneWithTrace | undefined {
  return (globalThis as unknown as { Zone?: ZoneWithTrace }).Zone
}

async function datadogAdaptor<T>(context: TraceContext, callback: TraceCallback<T>): Promise<T> {
  const start = performance.now()
  const callbackContext: TraceCallbackContext = {
    child(context, callback) {
      return datadogAdaptor(context, callback)
    },
    now() {
      return performance.now() - start
    },
  }
  try {
    return await callback(callbackContext)
  } finally {
    const durationMs = performance.now() - start
    // Do not measure http ops, as they are already measured by DevTools as network calls.
    if (!context.op.startsWith('http')) {
      try {
        if (typeof performance.measure === 'function') {
          performance.measure(context.op, { start })
        }
      } catch {
        // Jest / some browsers throw when User Timing is unavailable; tracing must still resolve.
      }
      recordE2eTraceSpan(context, durationMs)
    }
  }
}

/** Traces the callback. */
export async function trace<T>(context: TraceContext, callback: TraceCallback<T>): Promise<T> {
  const ZoneGlobal = getZoneGlobal()
  if (!ZoneGlobal) {
    return datadogAdaptor(context, callback)
  }
  const parentTrace = ZoneGlobal.current.get('trace')
  if (parentTrace) {
    return parentTrace(context, callback)
  } else {
    return datadogAdaptor(context, callback)
  }
}
