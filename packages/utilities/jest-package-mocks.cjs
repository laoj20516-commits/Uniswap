/**
 * Common mocks for this package. Intended for jest-setup (import as `utilities/jest-package-mocks.cjs`).
 *
 * 使用 .cjs 扩展名：utilities 包为 `"type": "module"`，同名 .js 会被 Node 当作 ESM，
 * Jest 用 require 加载时会报 “Must use import to load ES Module”。
 *
 * Notes:
 * * Try not to add test specific mocks here.
 * * Be wary of the import order.
 * * mocks can be overridden
 */

const util = require('util')

global.TextEncoder = util.TextEncoder
global.TextDecoder = util.TextDecoder

// Jest uses `react-native` export conditions; `jest.requireActual('utilities/src/environment/env')` loads
// `env.native.ts`, which imports `react-native-device-info` and crashes without a real native module.
jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: {
    getBundleId: jest.fn(() => 'com.uniswap.mobile'),
  },
}))

// `utilities` logger resolves `Datadog.native.ts` under Jest `react-native` conditions; the real package
// touches `NativeModules` at import time. Stub before any file pulls `utilities/src/logger/logger`.
jest.mock('@datadog/mobile-react-native', () => ({
  __esModule: true,
  ErrorSource: { SOURCE: 'source' },
  RumActionType: { CUSTOM: 'custom' },
  DdLogs: {
    debug: jest.fn(() => Promise.resolve()),
    info: jest.fn(() => Promise.resolve()),
    warn: jest.fn(() => Promise.resolve()),
    error: jest.fn(() => Promise.resolve()),
  },
  DdRum: {
    addAction: jest.fn(() => Promise.resolve()),
    addError: jest.fn(() => Promise.resolve()),
  },
  DdSdkReactNative: {
    setAttributes: jest.fn(() => Promise.resolve()),
  },
}))

jest.mock('expo-localization', () => ({
  getLocales: () => [
    {
      languageCode: 'en',
      languageTag: 'en-US',
      regionCode: null,
      currencyCode: null,
      currencySymbol: null,
      decimalSeparator: null,
      digitGroupingSeparator: null,
      textDirection: null,
      measurementSystem: null,
      temperatureUnit: null,
    },
  ],
}))

jest.mock('utilities/src/environment/env', () => {
  const actual = jest.requireActual('utilities/src/environment/env')
  return {
    ...actual,
    isTestEnv: jest.fn(() => true),
    isDevEnv: jest.fn(() => false),
    isBetaEnv: jest.fn(() => false),
    isProdEnv: jest.fn(() => false),
    isRNDev: jest.fn(() => true),
    isPlaywrightEnv: jest.fn(() => false),
  }
})

jest.mock('@datadog/browser-logs', () => ({
  datadogLogs: {
    // leave it empty as we should avoid it in test mode
    logger: {},
  },
}))

// Real `@datadog/browser-rum` entry calls `defineGlobal(..., 'DD_RUM', ...)` (browser-core). Loading it
// twice in one Jest process (e.g. duplicate resolution paths) triggers "SDK is loaded more than once".
// Match `packages/utilities/src/logger/mocks.ts`: stub RUM so tests never execute that side effect.
jest.mock('@datadog/browser-rum', () => ({
  datadogRum: {
    init: jest.fn(),
    getInternalContext: jest.fn(() => undefined),
    addError: jest.fn(),
    addAction: jest.fn(),
  },
}))

// Avoid real Amplitude init/network in Jest (async failures log after tests finish; leaks work).
jest.mock('@amplitude/analytics-browser', () => {
  const Identify = jest.fn().mockImplementation(() => ({
    clearAll: jest.fn().mockReturnThis(),
    postInsert: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
  }))
  return {
    init: jest.fn(),
    track: jest.fn(),
    identify: jest.fn(),
    setDeviceId: jest.fn(),
    getUserId: jest.fn(() => undefined),
    flush: jest.fn(),
    Identify,
  }
})

// Native analytics (`analytics.native.ts`) imports this package; same no-network boundary as browser.
jest.mock('@amplitude/analytics-react-native', () => {
  const Identify = jest.fn().mockImplementation(() => ({
    clearAll: jest.fn().mockReturnThis(),
    postInsert: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
  }))
  return {
    init: jest.fn(),
    track: jest.fn(),
    identify: jest.fn(),
    setDeviceId: jest.fn(),
    getUserId: jest.fn(() => undefined),
    flush: jest.fn(),
    Identify,
  }
})
