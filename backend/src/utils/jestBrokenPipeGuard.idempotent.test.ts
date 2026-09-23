import { describe, expect, it } from '@jest/globals'
import {BROKEN_PIPE_GUARDS_INSTALLED} from 'utilities/src/environment/brokenPipeGuard.js'

/**
 * Locks Jest setupFiles behavior: re-loading the CJS guard module must not stack
 * stdout/stderr `error` listeners (MaxListenersExceededWarning after ~11 suites).
 *
 * Idempotency is based on marked listeners already on the shared Socket (survives
 * Jest Proxy wrapping of `process`/`stdout`). Symbol latch on process/stdout is secondary.
 *
 * Runtime under test is still `jest-broken-pipe-guard.cjs`; the Symbol key matches
 * `Symbol.for('uniswap.brokenPipeGuardsInstalled')` in the TS SoT.
 */
describe('jest-broken-pipe-guard idempotency', () => {
  it('should not stack Socket error listeners when the CJS module is re-required', () => {
    jest.resetModules()
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const first = require('../../jest-broken-pipe-guard.cjs') as {
      installBrokenPipeStreamGuards: () => void
    }
    first.installBrokenPipeStreamGuards()
    const stdoutAfterFirst = process.stdout.listenerCount('error')
    const stderrAfterFirst = process.stderr.listenerCount('error')
    expect(stdoutAfterFirst).toBeGreaterThan(0)

    const markedOnStdout = process.stdout.listeners('error').some((fn) => {
      const markedFn = fn as Partial<Record<typeof BROKEN_PIPE_GUARDS_INSTALLED, true>>
      return Boolean(fn && markedFn[BROKEN_PIPE_GUARDS_INSTALLED])
    })
    expect(markedOnStdout).toBe(true)

    jest.resetModules()
    Reflect.deleteProperty(globalThis as object, BROKEN_PIPE_GUARDS_INSTALLED)
    // Simulate Jest replacing process/stdout Proxy (Symbol latch lost, Socket listeners remain).
    Reflect.deleteProperty(process as object, BROKEN_PIPE_GUARDS_INSTALLED)
    Reflect.deleteProperty(process.stdout as object, BROKEN_PIPE_GUARDS_INSTALLED)

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const second = require('../../jest-broken-pipe-guard.cjs') as {
      installBrokenPipeStreamGuards: () => void
    }
    second.installBrokenPipeStreamGuards()
    second.installBrokenPipeStreamGuards()

    expect(process.stdout.listenerCount('error')).toBe(stdoutAfterFirst)
    expect(process.stderr.listenerCount('error')).toBe(stderrAfterFirst)
  })
})
