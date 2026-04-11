import { Log } from '@statsig/client-core'
import 'utilities/jest-package-mocks.cjs'
import 'ui/jest-package-mocks.cjs'
import 'uniswap/jest-package-mocks'
import 'wallet/jest-package-mocks'

import 'uniswap/src/i18n' // Uses real translations for tests

// Hooks call useGateValue without StatsigProvider in many unit tests; SDK logs expected warns.
jest.spyOn(Log, 'warn').mockImplementation(() => {})

// For expected root saga failures, use finishExpectSagaWithExpectedRootFailure (wallet/src/test/expectSagaTest.ts).

jest.mock('uniswap/src/features/gas/hooks', () => ({
  useActiveGasStrategy: jest.fn().mockReturnValue({
    limitInflationFactor: 1.15,
    displayLimitInflationFactor: 1,
    priceInflationFactor: 1.5,
    percentileThresholdFor1559Fee: 75,
  }),
  useShadowGasStrategies: jest.fn().mockReturnValue([]),
}))

// Use web unicon
jest.mock('ui/src/components/Unicon', () => {
  return jest.requireActual('ui/src/components/Unicon/index.web.tsx')
})

// Use native modal
jest.mock('uniswap/src/components/modals/Modal', () => {
  return jest.requireActual('uniswap/src/components/modals/Modal.native.tsx')
})

// Use native clickable
jest.mock('ui/src/components/swipeablecards/ClickableWithinGesture', () => {
  return jest.requireActual('ui/src/components/swipeablecards/ClickableWithinGesture.native.tsx')
})

import crypto from "crypto"
Object.defineProperty(global, "crypto", {
  value: {
    getRandomValues: (arr) => crypto.randomBytes(arr.length),
    subtle: crypto.webcrypto.subtle,
  },
})

// RN's default test `requestAnimationFrame` does `setTimeout(() => callback(jest.now()), 0)`.
// If the timeout runs after Jest tears down the file's environment, `jest.now()` throws
// (ReferenceError: … torn down). Use a host timestamp instead so stray rAF callbacks are harmless.
global.requestAnimationFrame = function requestAnimationFrame(cb) {
  return setTimeout(() => cb(Date.now()), 0)
}
global.cancelAnimationFrame = function cancelAnimationFrame(id) {
  clearTimeout(id)
}

