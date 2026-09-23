import { Log } from '@statsig/client-core'
import 'utilities/jest-package-mocks.cjs'
import 'ui/jest-package-mocks.cjs'
import 'uniswap/jest-package-mocks'
import 'wallet/jest-package-mocks'

import 'uniswap/src/i18n' // Uses real translations for tests

// Hooks call useGateValue without StatsigProvider in many unit tests; SDK logs expected warns.
jest.spyOn(Log, 'warn').mockImplementation(() => {})

// For expected root saga failures, use finishExpectSagaWithExpectedRootFailure (wallet/src/test/expectSagaTest.ts).

// Stub only strategy hooks; other exports (useTransactionGasFee, …) must stay available.
// Eager `...requireActual` in the factory hits a circular init in Jest (gas/hooks ↔ API client graph).
jest.mock('uniswap/src/features/gas/hooks', () => {
  const useActiveGasStrategy = jest.fn().mockReturnValue({
    limitInflationFactor: 1.15,
    displayLimitInflationFactor: 1,
    priceInflationFactor: 1.5,
    percentileThresholdFor1559Fee: 75,
  })
  const useShadowGasStrategies = jest.fn().mockReturnValue([])
  let cachedActual
  const getActual = () => {
    if (!cachedActual) {
      cachedActual = jest.requireActual('uniswap/src/features/gas/hooks')
    }
    return cachedActual
  }
  return new Proxy(
    { useActiveGasStrategy, useShadowGasStrategies },
    {
      get(_target, prop) {
        if (prop === 'useActiveGasStrategy') {
          return useActiveGasStrategy
        }
        if (prop === 'useShadowGasStrategies') {
          return useShadowGasStrategies
        }
        const value = getActual()[prop]
        return typeof value === 'function' ? value.bind(getActual()) : value
      },
      ownKeys() {
        return Reflect.ownKeys(getActual())
      },
      getOwnPropertyDescriptor(_target, prop) {
        if (prop === 'useActiveGasStrategy' || prop === 'useShadowGasStrategies') {
          return {
            configurable: true,
            enumerable: true,
            value: prop === 'useActiveGasStrategy' ? useActiveGasStrategy : useShadowGasStrategies,
            writable: true,
          }
        }
        return Reflect.getOwnPropertyDescriptor(getActual(), prop)
      },
    },
  )
})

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

// Wallet jest maps `uniswap/*` without Metro `.native` resolution — use the native noop hook.
jest.mock('uniswap/src/features/smartWallet/mismatch/useOnDisconnectEffect', () => {
  return jest.requireActual('uniswap/src/features/smartWallet/mismatch/useOnDisconnectEffect.native.tsx')
})

jest.mock('utilities/src/connection/useIsOffline', () => {
  return jest.requireActual('utilities/src/connection/useIsOffline.native')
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

