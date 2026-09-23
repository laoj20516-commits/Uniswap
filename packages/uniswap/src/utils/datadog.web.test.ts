/**
 * @jest-environment jsdom
 *
 * Opts out of `utilities/jest-package-mocks.cjs` stubs for `@datadog/browser-*` so this suite resolves the
 * real published SDK entry points (same pattern as `packages/utilities/src/logger/datadog/Datadog.web.test.ts`).
 *
 * `initializeDatadog` + local sink use real `localDatadogSink` / `getLogger`; we do not `jest.mock` those.
 */
jest.unmock('@datadog/browser-logs')
jest.unmock('@datadog/browser-rum')

import type {
  RumEvent,
  RumEventDomainContext,
  RumFetchResourceEventDomainContext,
} from '@datadog/browser-rum'
import {
  datadogWebRumBeforeSend,
  initializeDatadog,
  resetDatadogWebInitForTests,
} from 'uniswap/src/utils/datadog.web'
import {
  isLocalDatadogObservabilityMode,
  markLocalDatadogObservabilityFromApp,
} from 'utilities/src/logger/datadog/isLocalDatadog'
import {
  clearLocalDatadog,
  getLocalDatadogSnapshot,
  pushLocalDatadog,
} from 'utilities/src/logger/datadog/localDatadogSink'

const env = process.env as Record<string, string | undefined>

function enableLocalDatadog(): void {
  env.REACT_APP_LOCAL_DATADOG = 'true'
  // Belt-and-suspenders: some workers may not mirror `process.env` the same as `config` aggregation.
  markLocalDatadogObservabilityFromApp(true)
}

function disableLocalDatadog(): void {
  delete env.REACT_APP_LOCAL_DATADOG
  delete env.LOCAL_DATADOG
  markLocalDatadogObservabilityFromApp(false)
}

describe('initializeDatadog', () => {
  beforeEach(() => {
    resetDatadogWebInitForTests()
    clearLocalDatadog()
    disableLocalDatadog()
  })

  afterEach(() => {
    resetDatadogWebInitForTests()
    disableLocalDatadog()
    clearLocalDatadog()
  })

  it('should return early when Datadog is disabled for the build and local observability is off', async () => {
    await expect(initializeDatadog('web')).resolves.toBeUndefined()
    expect(getLocalDatadogSnapshot()).toHaveLength(0)
  })

  it('should use the same local sink module as application code (probe push)', () => {
    enableLocalDatadog()
    pushLocalDatadog({ type: 'log', ts: 1, level: 'info', message: 'probe' })
    expect(getLocalDatadogSnapshot()).toHaveLength(1)
  })

  it('should run local web init when local observability is enabled even in Jest', async () => {
    enableLocalDatadog()
    expect(isLocalDatadogObservabilityMode()).toBe(true)
    await initializeDatadog('unit-test-app')
    const inits = getLocalDatadogSnapshot().filter((e) => e.type === 'local_init')
    expect(inits).toHaveLength(1)
    expect(inits[0]).toMatchObject({
      type: 'local_init',
      appName: 'unit-test-app',
    })
    expect(typeof (inits[0] as { userId?: string }).userId).toBe('string')
    expect((inits[0] as { userId?: string }).userId).toBeTruthy()
  })

  it('should only execute init once when initializeDatadog is awaited multiple times', async () => {
    enableLocalDatadog()
    await Promise.all([initializeDatadog('a'), initializeDatadog('b')])
    const inits = getLocalDatadogSnapshot().filter((e) => e.type === 'local_init')
    expect(inits).toHaveLength(1)
    expect(inits[0]).toMatchObject({ type: 'local_init', appName: 'a' })
  })
})

describe('datadogWebRumBeforeSend', () => {
  it('should strip chrome-extension host prefix from view.url', () => {
    const extId = 'a'.repeat(32)
    const event = {
      type: 'view',
      view: { url: `chrome-extension://${extId}/popup.html` },
    } as RumEvent
    const ctx = {} as RumEventDomainContext
    datadogWebRumBeforeSend(event, ctx)
    expect(event.view.url).toBe('popup.html')
  })

  it('should return false for console-sourced error events', () => {
    const event = {
      type: 'error',
      view: { url: 'https://app.example/swap' },
      error: { source: 'console', message: 'x' },
    } as RumEvent
    expect(datadogWebRumBeforeSend(event, {} as RumEventDomainContext)).toBe(false)
  })

  it('should rewrite chrome-extension segments inside error.stack for non-console errors', () => {
    const extId = 'b'.repeat(32)
    const event = {
      type: 'error',
      view: { url: 'https://app.example/' },
      error: {
        source: 'network',
        message: 'fail',
        stack: `Error: fail\n  at foo (chrome-extension://${extId}/injected.js:1:1)`,
      },
    } as RumEvent
    expect(datadogWebRumBeforeSend(event, {} as RumEventDomainContext)).toBe(true)
    expect((event.error as { stack?: string }).stack).not.toContain('chrome-extension://')
  })

  it('should attach operationName for graphql resource events when body JSON parses', () => {
    const event = {
      type: 'resource',
      view: { url: 'https://app.example/' },
      resource: { url: 'https://api.example/graphql' },
      context: {},
    } as RumEvent
    const ctx = {
      requestInit: { body: JSON.stringify({ operationName: 'TokenBalances' }) },
    } as RumFetchResourceEventDomainContext
    expect(datadogWebRumBeforeSend(event, ctx)).toBe(true)
    expect(
      (event as RumEvent & { context?: { operationName?: string } }).context?.operationName,
    ).toBe('TokenBalances')
  })

  it('should return true for a generic view event', () => {
    const event = { type: 'view', view: { url: 'https://app.example/' } } as RumEvent
    expect(datadogWebRumBeforeSend(event, {} as RumEventDomainContext)).toBe(true)
  })
})
