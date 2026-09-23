'use strict'

/**
 * Shared TanStack Query + RTL `act` wiring for Jest (uniswap / wallet / mobile / extension).
 *
 * `notifyManager` defaults can nest `act` inside `cancelQueries` / global teardown `act` → overlapping
 * `act()` and stuck hooks. Defer with `queueMicrotask` so synchronous batch work finishes first.
 *
 * @param {typeof import('@testing-library/react-native').act} actImpl RTL `act` (native or DOM)
 */
function installTanStackQueryNotifyManagerAct(actImpl) {
  const { notifyManager } = require('@tanstack/query-core')

  function scheduleNotifyInAct(callback) {
    queueMicrotask(() => {
      actImpl(() => {
        callback()
      })
    })
  }

  // Default `setScheduler` uses `setTimeout` → post-test macrotasks, `act` warnings, and open handles.
  notifyManager.setScheduler(scheduleNotifyInAct)
  notifyManager.setNotifyFunction(scheduleNotifyInAct)
  notifyManager.setBatchNotifyFunction(scheduleNotifyInAct)
}

/** Drain microtask-scheduled TanStack batches inside `act` (call before RTL unmount in global teardown). */
async function flushTanStackQueryNotifyManager(actImpl) {
  await actImpl(async () => {
    await new Promise((resolve) => queueMicrotask(resolve))
    await new Promise((resolve) => queueMicrotask(resolve))
  })
}

/**
 * RN `Animated` / web rAF can fire outside `act` under Jest; wrap so each frame runs inside the same
 * RTL `act` instance as hook tests.
 *
 * @param {typeof import('@testing-library/react-native').act} actImpl RTL `act` (native or DOM)
 */
function installActWrappedRequestAnimationFrame(actImpl) {
  const g = globalThis
  if (typeof g.requestAnimationFrame !== 'function') {
    return
  }
  const baseRaf = g.requestAnimationFrame.bind(g)
  const baseCancel =
    typeof g.cancelAnimationFrame === 'function' ? g.cancelAnimationFrame.bind(g) : undefined

  g.requestAnimationFrame = (callback) =>
    baseRaf((timestamp) => {
      actImpl(() => {
        callback(timestamp)
      })
    })

  if (baseCancel) {
    g.cancelAnimationFrame = baseCancel
  }

  if (typeof window !== 'undefined') {
    window.requestAnimationFrame = g.requestAnimationFrame
    if (baseCancel) {
      window.cancelAnimationFrame = g.cancelAnimationFrame
    }
  }
}

module.exports = {
  installTanStackQueryNotifyManagerAct,
  installActWrappedRequestAnimationFrame,
  flushTanStackQueryNotifyManager,
}
