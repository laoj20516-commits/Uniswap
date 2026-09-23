import { cleanup } from '@testing-library/react-native'
import {
  clearImmediate,
  clearInterval,
  clearTimeout,
  setImmediate,
  setInterval,
  setTimeout,
} from 'timers'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'

/**
 * Teardown goals match `apps/web/src/setupTests.core.ts`: clear UI + shared query state and never leak fake timers.
 *
 * **Order vs web:** Web runs `cleanup()` then `useRealTimers()`. On RN, `cleanup()` unmounts the tree while passive
 * effects still run; if a suite used `jest.useFakeTimers()`, globals can be in a state where `setTimeout` /
 * `clearTimeout` are not functions → React/Tamagui errors during unmount. So mobile restores **real timers first**,
 * then `cleanup()` + `SharedQueryClient.clear()`.
 *
 * **`useRealTimers()` alone is not always enough:** Jest’s fake-timer restore can leave `globalThis.setTimeout` in a
 * bad shape when combined with `config/jest-presets/jest/setup.js` forcing Node `timers` at load. Re-bind Node’s
 * implementations immediately before `cleanup()` so Navigation/Tamagui/Statsig unmount always sees real timers.
 *
 * **Animation frames count as timers:** RN `Animated` (the driver Tamagui uses for `animation` props) calls
 * `global.requestAnimationFrame` / `global.cancelAnimationFrame` while detaching values on unmount. Jest’s
 * fake-timer restore can leave those undefined, so an animated unmount throws
 * `global.cancelAnimationFrame is not a function`. They are re-bound to timeout-backed implementations too.
 *
 * Global hooks stay **synchronous**: async `afterEach` + RN `act` can hit Jest’s default hook timeout (60s).
 */
const FRAME_MS = 16

// Delegates to whichever `setTimeout` is installed when the frame is requested, so suites that opt into
// `jest.useFakeTimers()` still control frames (jest-expo's default frame shim behaves the same way).
function requestAnimationFrameViaTimeout(callback) {
  return (global.setTimeout ?? setTimeout)(() => callback(Date.now()), FRAME_MS)
}

function cancelAnimationFrameViaTimeout(handle) {
  const clearFrameTimeout = global.clearTimeout ?? clearTimeout
  clearFrameTimeout(handle)
}

function restoreRealTimersOnGlobals() {
  global.setTimeout = setTimeout
  global.clearTimeout = clearTimeout
  global.setInterval = setInterval
  global.clearInterval = clearInterval
  global.setImmediate = setImmediate
  global.clearImmediate = clearImmediate
  global.requestAnimationFrame = requestAnimationFrameViaTimeout
  global.cancelAnimationFrame = cancelAnimationFrameViaTimeout
  if (typeof window !== 'undefined') {
    window.setTimeout = setTimeout
    window.clearTimeout = clearTimeout
    window.setInterval = setInterval
    window.clearInterval = clearInterval
    window.requestAnimationFrame = requestAnimationFrameViaTimeout
    window.cancelAnimationFrame = cancelAnimationFrameViaTimeout
  }
}

function teardownUiAndQueryClient() {
  jest.useRealTimers()
  restoreRealTimersOnGlobals()
  cleanup()
  SharedQueryClient.clear()
}

beforeEach(() => {
  jest.useRealTimers()
  restoreRealTimersOnGlobals()
})

afterEach(() => {
  teardownUiAndQueryClient()
})

afterAll(() => {
  teardownUiAndQueryClient()
})
