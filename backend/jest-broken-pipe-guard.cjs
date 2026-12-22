'use strict'

/**
 * CJS mirror of `packages/utilities/src/environment/brokenPipeGuard.ts` for Jest setupFiles
 * (runs before ts-jest). Keep behavior in sync with the TypeScript source of truth.
 */

function isBrokenPipeError(err) {
  return err != null && typeof err === 'object' && err.code === 'EPIPE'
}

/**
 * Shared mark for handlers already registered on the real Socket / process.
 * Must stay in sync with `packages/utilities/src/environment/brokenPipeGuard.ts`.
 *
 * Jest may proxy `process`/`stdout` per file while the underlying Socket is shared —
 * Symbol latch on the Proxy is lost, but marked listeners on the Socket survive.
 */
const BROKEN_PIPE_GUARDS_INSTALLED = Symbol.for('uniswap.brokenPipeGuardsInstalled')

function hasMarkedBrokenPipeListener(emitter, event) {
  return emitter.listeners(event).some((fn) => Boolean(fn && fn[BROKEN_PIPE_GUARDS_INSTALLED]))
}

function createMarkedBrokenPipeStreamHandler() {
  function handler(err) {
    if (isBrokenPipeError(err)) {
      return
    }
    throw err
  }
  handler[BROKEN_PIPE_GUARDS_INSTALLED] = true
  return handler
}

function createMarkedBrokenPipeProcessHandler() {
  function handler(err) {
    if (isBrokenPipeError(err)) {
      return
    }
  }
  handler[BROKEN_PIPE_GUARDS_INSTALLED] = true
  return handler
}

function installBrokenPipeStreamGuards() {
  if (typeof process === 'undefined') {
    return
  }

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

  process[BROKEN_PIPE_GUARDS_INSTALLED] = true
  process.stdout[BROKEN_PIPE_GUARDS_INSTALLED] = true
}

module.exports = { isBrokenPipeError, installBrokenPipeStreamGuards }
