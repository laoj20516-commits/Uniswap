/**
 * Broken-pipe (EPIPE) on process stdout/stderr is normal when a downstream consumer closes
 * (terminal detach, Jest worker SIGTERM, `| head`, Docker log driver). It must not become
 * `uncaughtException` or Winston `exceptions.log` noise.
 */

export function isBrokenPipeError(err: unknown): boolean {
  return (
    err != null &&
    typeof err === 'object' &&
    'code' in err &&
    (err as NodeJS.ErrnoException).code === 'EPIPE'
  )
}

/**
 * Latch / handler identity key. Must stay `Symbol.for('uniswap.brokenPipeGuardsInstalled')`
 * so the Jest CJS mirror (`backend/jest-broken-pipe-guard.cjs`) and all tests share one mark.
 *
 * Why not only latch on `process` / `stdout`?
 * Jest may re-execute setupFiles per file and proxy `process` / `process.stdout` while the
 * underlying Socket stays shared. Symbol properties set on a Proxy are lost; `.on('error')`
 * still hits the real Socket → MaxListenersExceededWarning after ~11 suites.
 *
 * Source of truth for idempotency: scan `listeners('error')` for a function marked with this
 * Symbol (the mark lives on the already-registered listener, which survives Proxy wrapping).
 *
 * Note: `Symbol.for` is typed as `symbol` (not `unique symbol`), so latch types use
 * `Partial<Record<typeof …, true>>` instead of a computed property name (avoids TS1170 / TS7053).
 */
export const BROKEN_PIPE_GUARDS_INSTALLED = Symbol.for('uniswap.brokenPipeGuardsInstalled')

export type ProcessWithBrokenPipeLatch = NodeJS.Process &
  Partial<Record<typeof BROKEN_PIPE_GUARDS_INSTALLED, true>>

type StreamWithBrokenPipeLatch = NodeJS.WriteStream &
  Partial<Record<typeof BROKEN_PIPE_GUARDS_INSTALLED, true>>

type MarkedListener = ((...args: unknown[]) => void) &
  Partial<Record<typeof BROKEN_PIPE_GUARDS_INSTALLED, true>>

function hasMarkedBrokenPipeListener(emitter: NodeJS.EventEmitter, event: string): boolean {
  return emitter
    .listeners(event)
    .some((fn) => Boolean(fn && (fn as MarkedListener)[BROKEN_PIPE_GUARDS_INSTALLED]))
}

function createMarkedBrokenPipeStreamHandler(): MarkedListener {
  const handler: MarkedListener = (err: unknown) => {
    if (isBrokenPipeError(err)) {
      return
    }
    throw err
  }
  handler[BROKEN_PIPE_GUARDS_INSTALLED] = true
  return handler
}

function createMarkedBrokenPipeProcessHandler(): MarkedListener {
  const handler: MarkedListener = (err: unknown) => {
    if (isBrokenPipeError(err)) {
      return
    }
  }
  handler[BROKEN_PIPE_GUARDS_INSTALLED] = true
  return handler
}

/** Idempotent; safe in production servers, Jest workers, and one-off tsx scripts. */
export function installBrokenPipeStreamGuards(): void {
  if (typeof process === 'undefined') {
    return
  }
  const proc = process as ProcessWithBrokenPipeLatch
  const stdout = process.stdout as StreamWithBrokenPipeLatch

  for (const stream of [process.stdout, process.stderr]) {
    if (!hasMarkedBrokenPipeListener(stream, 'error')) {
      stream.on('error', createMarkedBrokenPipeStreamHandler())
    }
  }

  if (!hasMarkedBrokenPipeListener(process, 'uncaughtException')) {
    process.prependListener('uncaughtException', createMarkedBrokenPipeProcessHandler())
  }
  if (!hasMarkedBrokenPipeListener(process, 'unhandledRejection')) {
    process.prependListener('unhandledRejection', createMarkedBrokenPipeProcessHandler())
  }

  // Best-effort latch for callers/tests that inspect process/stdout (secondary to listener mark).
  proc[BROKEN_PIPE_GUARDS_INSTALLED] = true
  stdout[BROKEN_PIPE_GUARDS_INSTALLED] = true
}
