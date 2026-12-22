/**
 * Opts out of `jest-package-mocks.cjs` stub for `@datadog/mobile-react-native` so this suite loads the
 * **real** SDK (same approach as `Datadog.web.test.ts` + browser packages).
 *
 * Dynamic `import()` in `beforeAll` loads `Datadog.native` **after** `jest.unmock` so this file binds the
 * real SDK even when another suite loaded the stub first (Jest hoists `jest.unmock` ahead of imports).
 * Do **not** call `jest.resetModules()` here: it would fork a second `localDatadogSink` instance while this
 * file still holds the pre-reset `getLocalDatadogSnapshot` binding. Flow/RN syntax in `react-native` and Datadog sources
 * is compiled via `packages/utilities/babel.config.cjs` (`module:@react-native/babel-preset`) and the
 * shared preset allowlist in `config/jest-presets/jest/jest-preset-shared.js` (`@datadog/mobile-react-native`).
 *
 * Assertions use the real `localDatadogSink` and real Redux for local mode; we do not `jest.mock` the sink.
 */
jest.unmock('@datadog/mobile-react-native')

import { compose, createStore, type Reducer } from 'redux'
import { markLocalDatadogObservabilityFromApp } from 'utilities/src/logger/datadog/isLocalDatadog'
import {
  clearLocalDatadog,
  getLocalDatadogSnapshot,
} from 'utilities/src/logger/datadog/localDatadogSink'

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

type DatadogNativeModule = typeof import('utilities/src/logger/datadog/Datadog.native')

let native: DatadogNativeModule

beforeAll(async () => {
  native = await import('utilities/src/logger/datadog/Datadog.native')
})

describe('Datadog.native (local observability)', () => {
  beforeEach(() => {
    clearLocalDatadog()
    enableLocalDatadogEnv()
  })

  afterEach(() => {
    disableLocalDatadogEnv()
    clearLocalDatadog()
  })

  it('should append a structured log entry when logToDatadog is called', () => {
    native.logToDatadog('hello', {
      level: 'info',
      args: [1],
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
      args: [1],
    })
  })

  it('should append a warn-level log when logWarningToDatadog is called', () => {
    native.logWarningToDatadog('w', {
      level: 'info',
      args: [],
      fileName: 'a.ts',
      functionName: 'b',
    })
    expect(getLocalDatadogSnapshot()[0]).toMatchObject({
      type: 'log',
      level: 'warn',
      message: 'w',
    })
  })

  it('should append an error entry with merged reduxState in extra when logErrorToDatadog is called', () => {
    type S = { user: { id: string }; other: number }
    const reducer: Reducer<S> = (state = { user: { id: 'u1' }, other: 9 }, action) => {
      if (action.type === 'noop') {
        return state
      }
      return state
    }
    const store = createStore(
      reducer,
      compose(
        native.createDatadogReduxEnhancer({
          shouldLogReduxState: () => true,
        }),
      ),
    )
    store.dispatch({ type: 'noop' })

    const err = new Error('boom')
    native.logErrorToDatadog(err, {
      tags: { file: 't.ts', function: 'g' },
      extra: { code: 1 },
    })
    const errEntry = getLocalDatadogSnapshot().find((e) => e.type === 'error')
    expect(errEntry).toMatchObject({
      type: 'error',
      message: 'boom',
      context: {
        tags: { file: 't.ts', function: 'g' },
        extra: expect.objectContaining({
          code: 1,
          reduxState: { user: { id: 'u1' } },
        }),
      },
    })
  })

  it('should append an attributes entry when setAttributesToDatadog is called', async () => {
    await native.setAttributesToDatadog({ region: 'us' })
    expect(getLocalDatadogSnapshot()[0]).toMatchObject({
      type: 'attributes',
      attributes: { region: 'us' },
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
      compose(native.createDatadogReduxEnhancer({ shouldLogReduxState: () => false })),
    )
    store.dispatch({ type: 'INC' })
    expect(
      getLocalDatadogSnapshot().some(
        (e) => e.type === 'rum_action' && e.name === 'Redux Action: INC',
      ),
    ).toBe(true)
  })
})

describe('Datadog.native (non-local, Jest test env)', () => {
  beforeEach(() => {
    disableLocalDatadogEnv()
    clearLocalDatadog()
  })

  afterEach(() => {
    disableLocalDatadogEnv()
  })

  it('should no-op setAttributesToDatadog when not local and isTestEnv is true', async () => {
    await expect(native.setAttributesToDatadog({ x: 1 })).resolves.toBeUndefined()
    expect(getLocalDatadogSnapshot()).toHaveLength(0)
  })

  it('should no-op logToDatadog when not local and isTestEnv is true', () => {
    native.logToDatadog('skip', {
      level: 'info',
      args: [],
      fileName: 'f.ts',
      functionName: 'fn',
    })
    expect(getLocalDatadogSnapshot()).toHaveLength(0)
  })
})
