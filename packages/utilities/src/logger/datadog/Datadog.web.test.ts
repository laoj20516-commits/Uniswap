/**
 * @jest-environment jsdom
 *
 * This suite opts out of the package-wide `@datadog/browser-*` stubs in `jest-package-mocks.cjs` so
 * Jest resolves the **real** published SDK entry points. Assertions target the real in-memory sink
 * (`localDatadogSink`) and Redux; we do not `jest.mock` Datadog or the sink.
 */
jest.unmock('@datadog/browser-logs')
jest.unmock('@datadog/browser-rum')

import { compose, createStore, type Reducer } from 'redux'
import {
  attachUnhandledRejectionHandler,
  createDatadogReduxEnhancer,
  logErrorToDatadog,
  logToDatadog,
  logWarningToDatadog,
  setAttributesToDatadog,
} from 'utilities/src/logger/datadog/Datadog.web'
import { markLocalDatadogObservabilityFromApp } from 'utilities/src/logger/datadog/isLocalDatadog'
import {
  clearLocalDatadog,
  getLocalDatadogSnapshot,
} from 'utilities/src/logger/datadog/localDatadogSink'
import { NotImplementedError } from 'utilities/src/errors'

const env = process.env as Record<string, string | undefined>

function enableLocalDatadogEnv(): void {
  env.REACT_APP_LOCAL_DATADOG = 'true'
  markLocalDatadogObservabilityFromApp(false)
}

function disableLocalDatadogEnv(): void {
  delete env.REACT_APP_LOCAL_DATADOG
  delete env.LOCAL_DATADOG
  markLocalDatadogObservabilityFromApp(false)
}

/** jsdom does not always define `PromiseRejectionEvent`; the handler only reads `reason` (see Datadog.web). */
function dispatchUnhandledRejection(reason: unknown): void {
  if (typeof PromiseRejectionEvent !== 'undefined') {
    window.dispatchEvent(
      new PromiseRejectionEvent('unhandledrejection', {
        promise: Promise.resolve(),
        reason,
      }),
    )
    return
  }
  const evt = new Event('unhandledrejection', { cancelable: true }) as Event & {
    promise: Promise<unknown>
    reason: unknown
  }
  evt.promise = Promise.resolve()
  evt.reason = reason
  window.dispatchEvent(evt)
}

describe('Datadog.web (non-local observability)', () => {
  beforeEach(() => {
    disableLocalDatadogEnv()
    clearLocalDatadog()
  })

  afterEach(() => {
    disableLocalDatadogEnv()
  })

  it('should throw NotImplementedError from attachUnhandledRejectionHandler', () => {
    expect(() => attachUnhandledRejectionHandler()).toThrow(NotImplementedError)
    expect(() => attachUnhandledRejectionHandler()).toThrow(/attachUnhandledRejectionHandler/)
  })

  it('should throw NotImplementedError from setAttributesToDatadog', async () => {
    await expect(setAttributesToDatadog({ k: 1 })).rejects.toThrow(NotImplementedError)
    await expect(setAttributesToDatadog({ k: 1 })).rejects.toThrow(/setAttributes/)
  })
})

describe('Datadog.web (local observability)', () => {
  beforeEach(() => {
    clearLocalDatadog()
    enableLocalDatadogEnv()
  })

  afterEach(() => {
    disableLocalDatadogEnv()
    clearLocalDatadog()
  })

  it('should append a structured log entry when logToDatadog is called', () => {
    logToDatadog('hello', {
      level: 'info',
      args: [1, 'two'],
      fileName: 'f.ts',
      functionName: 'fn',
    })
    const snap = getLocalDatadogSnapshot()
    expect(snap).toHaveLength(1)
    expect(snap[0]).toMatchObject({
      type: 'log',
      level: 'info',
      message: 'hello',
      fileName: 'f.ts',
      functionName: 'fn',
      args: [1, 'two'],
    })
  })

  it('should append a warn-level log when logWarningToDatadog is called', () => {
    logWarningToDatadog('w', {
      level: 'info',
      args: [],
      fileName: 'a.ts',
      functionName: 'b',
    })
    const snap = getLocalDatadogSnapshot()
    expect(snap[0]).toMatchObject({
      type: 'log',
      level: 'warn',
      message: 'w',
      fileName: 'a.ts',
      functionName: 'b',
    })
  })

  it('should append an error entry with context when logErrorToDatadog is called', () => {
    const err = new Error('boom')
    err.name = 'CustomErr'
    logErrorToDatadog(err, {
      tags: { file: 't.ts', function: 'g' },
      extra: { code: 42 },
    })
    const snap = getLocalDatadogSnapshot()
    expect(snap[0]).toMatchObject({
      type: 'error',
      name: 'CustomErr',
      message: 'boom',
      context: {
        tags: { file: 't.ts', function: 'g' },
        extra: { code: 42 },
      },
    })
  })

  it('should append an attributes entry when setAttributesToDatadog is called', async () => {
    await setAttributesToDatadog({ region: 'us', nested: { x: true } })
    const snap = getLocalDatadogSnapshot()
    expect(snap[0]).toMatchObject({
      type: 'attributes',
      attributes: { region: 'us', nested: { x: true } },
    })
  })

  it('should push rum_action entries from createDatadogReduxEnhancer when actions dispatch', () => {
    type S = { n: number }
    const reducer: Reducer<S> = (state = { n: 0 }, action) => {
      if (action.type === 'INC') {
        return { n: state.n + 1 }
      }
      return state
    }
    const store = createStore(
      reducer,
      compose(createDatadogReduxEnhancer({ shouldLogReduxState: () => false })),
    )
    store.dispatch({ type: 'INC' })
    const snap = getLocalDatadogSnapshot()
    expect(snap.some((e) => e.type === 'rum_action' && e.name === 'Redux Action: INC')).toBe(true)
  })

  it('should attach idempotently and record one sink entry per unhandledrejection event', () => {
    clearLocalDatadog()
    attachUnhandledRejectionHandler()
    attachUnhandledRejectionHandler()

    dispatchUnhandledRejection(new Error('intentional-test-rejection'))

    const rows = getLocalDatadogSnapshot().filter(
      (e) =>
        e.type === 'log' &&
        e.level === 'error' &&
        typeof e.message === 'string' &&
        e.message.includes('unhandledrejection') &&
        e.message.includes('intentional-test-rejection'),
    )
    expect(rows).toHaveLength(1)

    clearLocalDatadog()
    dispatchUnhandledRejection(new Error('second-rejection'))
    const rows2 = getLocalDatadogSnapshot().filter(
      (e) =>
        e.type === 'log' &&
        typeof e.message === 'string' &&
        e.message.includes('second-rejection'),
    )
    expect(rows2).toHaveLength(1)
  })
})
