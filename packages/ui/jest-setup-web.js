/**
 * Minimal setup for `jest.config.web.cjs` (jsdom + react-native-web).
 * Do not load `config/jest-presets/jest/setup.js` here — it `jest.mock`s
 * `react-native/Libraries/...` paths that do not exist under `react-native-web`.
 */
const { TextEncoder, TextDecoder } = require('util')
const { noOpFunction } = require('utilities/src/test/utils')

if (!global.TextEncoder) {
  global.TextEncoder = TextEncoder
}
if (!global.TextDecoder) {
  global.TextDecoder = TextDecoder
}

// Tamagui / @tamagui/select read `matchMedia` at import time in jsdom.
// setupFiles run before Jest globals exist — use `noOpFunction` from utilities test utils, not `jest.fn()`.
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: noOpFunction,
      removeListener: noOpFunction,
      addEventListener: noOpFunction,
      removeEventListener: noOpFunction,
      dispatchEvent: () => false,
    }),
  })
}

if (!global.__fbBatchedBridgeConfig) {
  global.__fbBatchedBridgeConfig = {
    remoteModuleConfig: [],
    localModulesConfig: [],
  }
}
