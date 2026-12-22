import {
  BROKEN_PIPE_GUARDS_INSTALLED,
  installBrokenPipeStreamGuards,
  isBrokenPipeError,
  type ProcessWithBrokenPipeLatch,
} from 'utilities/src/environment/brokenPipeGuard'

describe('brokenPipeGuard', () => {
  it('should detect EPIPE errors', () => {
    expect(isBrokenPipeError({ code: 'EPIPE' })).toBe(true)
    expect(isBrokenPipeError(new Error('other'))).toBe(false)
    expect(isBrokenPipeError(null)).toBe(false)
  })

  it('should install stream guards idempotently', () => {
    installBrokenPipeStreamGuards()
    const stdoutAfterFirst = process.stdout.listenerCount('error')
    const stderrAfterFirst = process.stderr.listenerCount('error')
    expect(stdoutAfterFirst).toBeGreaterThan(0)
    expect(stderrAfterFirst).toBeGreaterThan(0)

    installBrokenPipeStreamGuards()
    installBrokenPipeStreamGuards()
    expect(process.stdout.listenerCount('error')).toBe(stdoutAfterFirst)
    expect(process.stderr.listenerCount('error')).toBe(stderrAfterFirst)
  })

  it('should keep latch on process so Jest sandbox globalThis cannot stack listeners', () => {
    installBrokenPipeStreamGuards()
    expect((process as ProcessWithBrokenPipeLatch)[BROKEN_PIPE_GUARDS_INSTALLED]).toBe(true)

    const stdoutCount = process.stdout.listenerCount('error')
    // Sandbox globalThis must not be required — clearing it must not re-install.
    Reflect.deleteProperty(globalThis as object, BROKEN_PIPE_GUARDS_INSTALLED)
    installBrokenPipeStreamGuards()
    expect(process.stdout.listenerCount('error')).toBe(stdoutCount)
  })

  it('should not re-install when process latch is cleared but marked listeners remain', () => {
    installBrokenPipeStreamGuards()
    const stdoutCount = process.stdout.listenerCount('error')
    Reflect.deleteProperty(process as object, BROKEN_PIPE_GUARDS_INSTALLED)
    Reflect.deleteProperty(process.stdout as object, BROKEN_PIPE_GUARDS_INSTALLED)
    installBrokenPipeStreamGuards()
    expect(process.stdout.listenerCount('error')).toBe(stdoutCount)
  })

  it('should detect marked listeners via EventEmitter API when stdout Symbol latch is absent', () => {
    installBrokenPipeStreamGuards()
    const marked = process.stdout.listeners('error').some((fn) => {
      const markedFn = fn as Partial<Record<typeof BROKEN_PIPE_GUARDS_INSTALLED, true>>
      return Boolean(fn && markedFn[BROKEN_PIPE_GUARDS_INSTALLED])
    })
    expect(marked).toBe(true)
  })
})
