/**
 * Behavioral coverage for `logger.ts`:
 * - Spies on `console.*` with **silent** `mockImplementation` so Jest does not echo every log under “● Console”
 *   (that section is not a failure — it was stdout from call-through spies). Assertions still use `mock.calls`.
 * - Real web platform implementation (`index.web.ts`), not a hand-written stub factory.
 *
 * `utilities/jest-package-mocks` replaces `isTestEnv` / `isDevEnv` with jest.fn; tests temporarily flip
 * those implementations when asserting `getLogger` / `getDevLogger` branching (still the real functions).
 *
 * Mobile `console.log` layout matches `formatMobileLogParts` in `logMessageFormat.test.ts`; this suite binds one real platform (`index.web.ts`) for stable module cache.
 */
jest.mock('utilities/src/platform', () =>
  jest.requireActual(require.resolve('../platform/index.web.ts')),
)

import { isDevEnv, isTestEnv } from 'utilities/src/environment/env'
import { addErrorExtras, getDevLogger, getLogger, logger } from 'utilities/src/logger/logger'

const mockedIsTestEnv = isTestEnv as jest.MockedFunction<typeof isTestEnv>
const mockedIsDevEnv = isDevEnv as jest.MockedFunction<typeof isDevEnv>

/** Mutable view of `process.env` for tests (Node types mark entries read-only). */
const procEnv = process.env as Record<string, string | undefined>

/** Spy without printing to the test runner transcript (avoids noisy “● Console” blocks). */
function silentConsoleSpy(
  method: 'info' | 'debug' | 'warn' | 'error',
): jest.SpiedFunction<(typeof console)[typeof method]> {
  return jest
    .spyOn(console, method)
    .mockImplementation((() => {}) as (typeof console)[typeof method])
}

describe('logger', () => {
  let devBackup: boolean | undefined

  beforeAll(() => {
    devBackup = (globalThis as { __DEV__?: boolean }).__DEV__
    const globalDev = globalThis as { __DEV__?: boolean }
    globalDev.__DEV__ = true
  })

  afterAll(() => {
    const globalDev = globalThis as { __DEV__?: boolean }
    globalDev.__DEV__ = devBackup
  })

  beforeEach(() => {
    mockedIsTestEnv.mockReturnValue(false)
  })

  afterEach(() => {
    mockedIsTestEnv.mockReturnValue(true)
    mockedIsDevEnv.mockReturnValue(false)
    jest.restoreAllMocks()
  })

  describe('console forwarding (web / interface runtime)', () => {
    it('should pass one formatted line and trailing args to console.info', () => {
      const spy = silentConsoleSpy('info')
      logger.info('Metrics.ts', 'record', 'done', { id: 1 })
      expect(spy).toHaveBeenCalledTimes(1)
      const firstCall = spy.mock.calls[0]
      expect(firstCall).toBeDefined()
      const [line, extra] = firstCall as [string, unknown]
      expect(typeof line).toBe('string')
      expect(line).toMatch(/^\[\d{2}:\d{2}:\d{2}\.\d{3}\] \[INFO\] Metrics\.ts#record: done$/)
      expect(extra).toEqual({ id: 1 })
    })

    it('should use console.debug for debug level', () => {
      const spy = silentConsoleSpy('debug')
      logger.debug('Swap.tsx', 'quote', 'fetching')
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0]?.[0]).toMatch(
        /^\[\d{2}:\d{2}:\d{2}\.\d{3}\] \[DEBUG\] Swap\.tsx#quote: fetching$/,
      )
    })

    it('should use console.warn for warn level', () => {
      const spy = silentConsoleSpy('warn')
      logger.warn('Rpc.ts', 'call', 'slow')
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0]?.[0]).toMatch(
        /^\[\d{2}:\d{2}:\d{2}\.\d{3}\] \[WARN\] Rpc\.ts#call: slow$/,
      )
    })

    it('should forward logger.error to console.error with context', () => {
      const spy = silentConsoleSpy('error')
      const err = new Error('boom')
      const ctx = { tags: { file: 'x.ts', function: 'run' }, extra: { detail: 'z' } }
      logger.error(err, ctx)
      expect(spy).toHaveBeenCalledWith(err, ctx)
    })

    it('should omit debug/info/warn console output in production when __DEV__ is false', () => {
      const origEnv = procEnv.NODE_ENV
      const globalDev = globalThis as { __DEV__?: boolean }
      const origDev = globalDev.__DEV__
      try {
        procEnv.NODE_ENV = 'production'
        globalDev.__DEV__ = false

        const infoSpy = silentConsoleSpy('info')
        const debugSpy = silentConsoleSpy('debug')
        const warnSpy = silentConsoleSpy('warn')

        logger.info('Prod.ts', 'x', 'quiet')
        logger.debug('Prod.ts', 'x', 'quiet')
        logger.warn('Prod.ts', 'x', 'quiet')

        expect(infoSpy).not.toHaveBeenCalled()
        expect(debugSpy).not.toHaveBeenCalled()
        expect(warnSpy).not.toHaveBeenCalled()
      } finally {
        procEnv.NODE_ENV = origEnv
        globalDev.__DEV__ = origDev
      }
    })

    it('should still emit logger.error to console in production when interface runtime applies', () => {
      const origEnv = procEnv.NODE_ENV
      const globalDev = globalThis as { __DEV__?: boolean }
      const origDev = globalDev.__DEV__
      try {
        procEnv.NODE_ENV = 'production'
        globalDev.__DEV__ = false

        const spy = silentConsoleSpy('error')
        const err = new Error('prod boom')
        const ctx = { tags: { file: 'x.ts', function: 'run' } }
        logger.error(err, ctx)
        expect(spy).toHaveBeenCalledWith(err, ctx)
      } finally {
        procEnv.NODE_ENV = origEnv
        globalDev.__DEV__ = origDev
      }
    })
  })

  describe('getLogger', () => {
    it('should return a noop logger when isTestEnv is true', () => {
      mockedIsTestEnv.mockReturnValue(true)
      const spy = silentConsoleSpy('info')
      getLogger().info('Quiet.ts', 'x', 'silent')
      expect(spy).not.toHaveBeenCalled()
    })

    it('should return the real logger when isTestEnv is false', () => {
      mockedIsTestEnv.mockReturnValue(false)
      const spy = silentConsoleSpy('info')
      getLogger().info('Loud.ts', 'x', 'heard')
      expect(spy).toHaveBeenCalledTimes(1)
    })
  })

  describe('getDevLogger', () => {
    it('should forward logs only when isDevEnv is true', () => {
      mockedIsTestEnv.mockReturnValue(false)
      const spy = silentConsoleSpy('info')

      mockedIsDevEnv.mockReturnValue(false)
      getDevLogger().info('DevOnly.ts', 'x', 'off')
      expect(spy).not.toHaveBeenCalled()

      mockedIsDevEnv.mockReturnValue(true)
      getDevLogger().info('DevOnly.ts', 'x', 'on')
      expect(spy).toHaveBeenCalledTimes(1)
    })
  })

  describe('addErrorExtras', () => {
    it('should return the original context when error is not an Error', () => {
      const ctx = { tags: { file: 'f', function: 'g' } }
      expect(addErrorExtras('plain', ctx)).toBe(ctx)
    })

    it('should merge RN extras when present on an Error instance', () => {
      const rich = new Error('x') as Error & {
        nativeStackAndroid?: unknown[]
        userInfo?: Record<string, unknown>
      }
      rich.nativeStackAndroid = [{ line: 1 }]
      rich.userInfo = { code: 7 }

      const ctx = { tags: { file: 'f', function: 'g' }, extra: { before: true } }
      const next = addErrorExtras(rich, ctx)

      expect(next).not.toBe(ctx)
      expect(next.extra).toEqual({
        before: true,
        nativeStackAndroid: [{ line: 1 }],
        userInfo: { code: 7 },
      })
    })

    it('should skip empty nativeStackAndroid arrays', () => {
      const err = new Error('x') as Error & { nativeStackAndroid?: unknown[] }
      err.nativeStackAndroid = []
      const ctx = { tags: { file: 'f', function: 'g' } }
      const next = addErrorExtras(err, ctx)
      expect(next.extra?.nativeStackAndroid).toBeUndefined()
    })
  })
})
