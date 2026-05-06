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
 * Global hooks stay **synchronous**: async `afterEach` + RN `act` can hit Jest’s default hook timeout (60s).
 */
function restoreRealTimersOnGlobals() {
  globalThis.setTimeout = setTimeout
  globalThis.clearTimeout = clearTimeout
  globalThis.setInterval = setInterval
  globalThis.clearInterval = clearInterval
  globalThis.setImmediate = setImmediate
  globalThis.clearImmediate = clearImmediate
  global.setTimeout = setTimeout
  global.clearTimeout = clearTimeout
  global.setInterval = setInterval
  global.clearInterval = clearInterval
  if (typeof window !== 'undefined') {
    window.setTimeout = setTimeout
    window.clearTimeout = clearTimeout
    window.setInterval = setInterval
    window.clearInterval = clearInterval
  }
  if (typeof self !== 'undefined') {
    self.setTimeout = setTimeout
    self.clearTimeout = clearTimeout
    self.setInterval = setInterval
    self.clearInterval = clearInterval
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
