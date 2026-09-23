// Sets up global.chrome in jest environment
//
const storage = require('mem-storage-area')
const mockRNCNetInfo = require('@react-native-community/netinfo/jest/netinfo-mock.js')
const mockAsyncStorage = require('@react-native-async-storage/async-storage/jest/async-storage-mock')
const { TextEncoder, TextDecoder } = require('util')
const timers = require('timers')
const originalConsoleWarn = console.warn.bind(console)
require('react-native-gesture-handler/jestSetup')

console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes("Timing native module is not available, can't set timers.")) {
    return
  }
  originalConsoleWarn(...args)
}

if (!global.TextEncoder) {
  global.TextEncoder = TextEncoder
}
if (!global.TextDecoder) {
  global.TextDecoder = TextDecoder
}

/**
 * Force Node's `timers` onto global/window/self (legacy RN / jsdom quirk).
 * That baseline fights `jest.useFakeTimers()` (Jest saves/restores whatever was here) and can make
 * timer + `performance` behavior harder to reason about.
 *
 * Opt out per package: set `process.env.JEST_SKIP_PRESET_NODE_TIMERS_PATCH = '1'` in that package's
 * `jest.config` **before** this file is first required (see `packages/uniswap/jest.config.js`).
 */
const skipPresetNodeTimersPatch = process.env.JEST_SKIP_PRESET_NODE_TIMERS_PATCH === '1'
if (!skipPresetNodeTimersPatch) {
  global.setTimeout = timers.setTimeout
  global.clearTimeout = timers.clearTimeout
  global.setInterval = timers.setInterval
  global.clearInterval = timers.clearInterval
  globalThis.setTimeout = timers.setTimeout
  globalThis.clearTimeout = timers.clearTimeout
  globalThis.setInterval = timers.setInterval
  globalThis.clearInterval = timers.clearInterval
  if (typeof window !== 'undefined') {
    window.setTimeout = timers.setTimeout
    window.clearTimeout = timers.clearTimeout
    window.setInterval = timers.setInterval
    window.clearInterval = timers.clearInterval
  }
  if (typeof self !== 'undefined') {
    self.setTimeout = timers.setTimeout
    self.clearTimeout = timers.clearTimeout
    self.setInterval = timers.setInterval
    self.clearInterval = timers.clearInterval
  }
}

/**
 * RN / jest-expo-style globals often omit Node's `setImmediate`, while deps (e.g. TanStack Query
 * `notifyManager`) schedule macrotasks with it. This is independent of `JEST_SKIP_PRESET_NODE_TIMERS_PATCH`:
 * that flag only skips copying `setTimeout`/`setInterval` onto global/window/self.
 */
function polyfillSetImmediateFromNodeTimers() {
  if (typeof timers.setImmediate !== 'function' || typeof timers.clearImmediate !== 'function') {
    return
  }
  const { setImmediate: si, clearImmediate: ci } = timers
  if (typeof globalThis.setImmediate !== 'function') {
    globalThis.setImmediate = si
    globalThis.clearImmediate = ci
  }
  if (typeof global.setImmediate !== 'function') {
    global.setImmediate = si
    global.clearImmediate = ci
  }
  if (typeof window !== 'undefined' && typeof window.setImmediate !== 'function') {
    window.setImmediate = si
    window.clearImmediate = ci
  }
  if (typeof self !== 'undefined' && typeof self.setImmediate !== 'function') {
    self.setImmediate = si
    self.clearImmediate = ci
  }
}
polyfillSetImmediateFromNodeTimers()

if (!global.__fbBatchedBridgeConfig) {
  global.__fbBatchedBridgeConfig = {
    remoteModuleConfig: [],
    localModulesConfig: [],
  }
}
// Reanimated stub: use jest-preset `moduleNameMapper` → `jest-react-native-reanimated-shim.cjs` only.
// Do not call `jest.mock('react-native-reanimated', () => require(shim))` here — it recurses with the mapper.
jest.mock('react-native/Libraries/TurboModule/TurboModuleRegistry', () => ({
  get: () => null,
  getEnforcing: (name) => {
    if (name === 'PlatformConstants') {
      return {
        getConstants: () => ({
          forceTouchAvailable: false,
          interfaceIdiom: 'phone',
          isTesting: true,
          osVersion: 'test',
          reactNativeVersion: { major: 0, minor: 76, patch: 9 },
        }),
      }
    }
    return {}
  },
}))
jest.mock('react-native/Libraries/ReactNative/NativeUIManager', () => ({
  getConstants: () => ({}),
}))
jest.mock('react-native/src/private/specs/modules/NativeDeviceInfo', () => ({
  getConstants: () => ({
    Dimensions: {
      window: {
        width: 390,
        height: 844,
        scale: 3,
        fontScale: 1,
      },
      screen: {
        width: 390,
        height: 844,
        scale: 3,
        fontScale: 1,
      },
    },
  }),
}))
jest.mock('react-native/src/private/specs/modules/NativeExceptionsManager', () => ({
  reportException: jest.fn(),
  reportFatalException: jest.fn(),
  reportSoftException: jest.fn(),
  dismissRedbox: jest.fn(),
}))
jest.mock('react-native/Libraries/Settings/NativeSettingsManager', () => ({
  getConstants: () => ({
    settings: {},
  }),
}))
jest.mock('react-native/Libraries/Settings/NativeSettingsManager.js', () => ({
  getConstants: () => ({
    settings: {},
  }),
}))

// required polyfill for rtk-query baseQueryFn
require('cross-fetch/polyfill')

// `setupFiles` (e.g. `apps/extension/jest-setup.js`) may assign `global.chrome` from `jest-chrome` first.
// This file runs in `setupFilesAfterEnv` **after** `setupFiles`. Replacing `global.chrome` with a tiny
// object breaks extension code that touches `chrome.runtime.*`, `chrome.tabs.*`, `chrome.windows.*`, etc.
// at import time (see `messagePassing/platform.ts`, `background.ts`, `storeSynchronization.ts`, …).

/** Minimal Chrome extension Event shape used across `jest-chrome` and plain stubs. */
function createChromeEventStub() {
  return {
    addListener: jest.fn(),
    removeListener: jest.fn(),
    hasListener: jest.fn(),
  }
}

const JEST_EXTENSION_ID = 'jest-extension-id'
const mockTab = { id: 1, windowId: 1, active: true, url: 'about:blank' }
const mockWindow = { id: 1, focused: true, tabs: [mockTab] }

function createChromeExtensionStub() {
  return {
    storage: {
      ...storage, // mem-storage-area: local/sync/managed + onChanged (Emitter with addListener)
      session: {
        set: jest.fn(),
        get: jest.fn(),
      },
    },
    runtime: {
      id: JEST_EXTENSION_ID,
      getURL: (path) => `chrome-extension://${JEST_EXTENSION_ID}/${path}`,
      getManifest: jest.fn(() => ({ version: '0.0.0-test' })),
      onMessage: createChromeEventStub(),
      onMessageExternal: createChromeEventStub(),
      onConnect: createChromeEventStub(),
      onInstalled: createChromeEventStub(),
      sendMessage: jest.fn(() => Promise.resolve()),
      connect: jest.fn(() => ({
        name: '',
        sender: { id: JEST_EXTENSION_ID },
        onMessage: createChromeEventStub(),
        onDisconnect: createChromeEventStub(),
        postMessage: jest.fn(),
        disconnect: jest.fn(),
      })),
    },
    tabs: {
      onActivated: createChromeEventStub(),
      onUpdated: createChromeEventStub(),
      sendMessage: jest.fn(() => Promise.resolve()),
      query: jest.fn((_queryInfo, callback) => {
        const res = []
        if (typeof callback === 'function') {
          callback(res)
        }
        return Promise.resolve(res)
      }),
      create: jest.fn(() => Promise.resolve(mockTab)),
      update: jest.fn(() => Promise.resolve(mockTab)),
      reload: jest.fn(() => Promise.resolve()),
      get: jest.fn(() => Promise.resolve(mockTab)),
      getCurrent: jest.fn(() => Promise.resolve(mockTab)),
      remove: jest.fn(() => Promise.resolve()),
    },
    windows: {
      onFocusChanged: createChromeEventStub(),
      getCurrent: jest.fn((callback) => {
        if (typeof callback === 'function') {
          callback(mockWindow)
        }
        return Promise.resolve(mockWindow)
      }),
      get: jest.fn(() => Promise.resolve(mockWindow)),
      getAll: jest.fn(() => Promise.resolve([mockWindow])),
      update: jest.fn(() => Promise.resolve(mockWindow)),
      create: jest.fn(() => Promise.resolve(mockWindow)),
      remove: jest.fn(() => Promise.resolve()),
    },
    action: {
      onClicked: createChromeEventStub(),
    },
  }
}

const chromeStub = createChromeExtensionStub()

const hasRuntimeOnMessageListener =
  typeof global.chrome?.runtime?.onMessage?.addListener === 'function'

if (hasRuntimeOnMessageListener) {
  // Keep `jest-chrome` (Proxy) intact; do not assign a plain object over `global.chrome`.
  if (typeof global.chrome.runtime.getURL !== 'function') {
    global.chrome.runtime.getURL = chromeStub.runtime.getURL
  }
  if (typeof global.chrome.runtime.getManifest !== 'function') {
    global.chrome.runtime.getManifest = chromeStub.runtime.getManifest
  }
} else {
  global.chrome = chromeStub
}

// Setup Async Storage mocking: https://react-native-async-storage.github.io/async-storage/docs/advanced/jest/
jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage)

// Mock redux-persist due to type issue in CI
// https://github.com/rt2zz/redux-persist/issues/1243#issuecomment-692609748
jest.mock('redux-persist', () => {
  const real = jest.requireActual('redux-persist')
  return {
    ...real,
    persistReducer: jest.fn().mockImplementation((_config, reducers) => reducers),
  }
})

// Mock expo clipboard lib due to native deps.
// `virtual: true` matches expo-web-browser / expo-local-authentication below so packages that
// only consume the shared Jest preset (e.g. utilities) need not declare unused expo modules.
jest.mock(
  'expo-clipboard',
  () => ({
    setString: jest.fn(),
    setStringAsync: jest.fn(),
    getStringAsync: () => Promise.resolve(),
  }),
  { virtual: true },
)
jest.mock('expo-blur', () => ({ BlurView: {} }), { virtual: true })
jest.mock(
  'expo-haptics',
  () => ({
    impactAsync: jest.fn(),
    notificationAsync: jest.fn(),
    ImpactFeedbackStyle: jest.fn(),
  }),
  { virtual: true },
)
jest.mock(
  'expo-linear-gradient',
  () => ({ LinearGradient: () => 'ExpoLinearGradient' }),
  { virtual: true },
)
jest.mock('expo-screen-capture', () => ({ addScreenshotListener: jest.fn() }), { virtual: true })

jest.mock(
  'expo-local-authentication',
  () => ({
    __esModule: true,
    AuthenticationType: {
      FINGERPRINT: 1,
      FACIAL_RECOGNITION: 2,
      IRIS: 3,
    },
    hasHardwareAsync: jest.fn().mockResolvedValue(true),
    isEnrolledAsync: jest.fn().mockResolvedValue(true),
    authenticateAsync: jest.fn().mockResolvedValue({ success: true }),
    cancelAuthenticate: jest.fn(),
    supportedAuthenticationTypesAsync: jest.fn().mockResolvedValue([1, 2]),
  }),
  { virtual: true },
)

// Mock Amplitde log reporting
jest.mock('@amplitude/analytics-react-native', () => ({
  flush: () => jest.fn(),
  identify: () => jest.fn(),
  init: () => jest.fn(),
  setDeviceId: () => jest.fn(),
  track: () => jest.fn(),
}))

jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => {
  return class NativeEventEmitter {
    addListener() {
      return { remove: jest.fn() }
    }
    removeAllListeners() {}
    removeSubscription() {}
    emit() {}
    listenerCount() {
      return 0
    }
  }
})
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter.js', () => {
  return class NativeEventEmitter {
    addListener() {
      return { remove: jest.fn() }
    }
    removeAllListeners() {}
    removeSubscription() {}
    emit() {}
    listenerCount() {
      return 0
    }
  }
})
jest.mock('react-native-device-info', () => ({
  getUniqueId: jest.fn(() => 'test-device-id'),
  getVersion: jest.fn(() => '1.0.0'),
  getBuildNumber: jest.fn(() => '1'),
  getSystemName: jest.fn(() => 'iOS'),
  getSystemVersion: jest.fn(() => '18.0'),
  getModel: jest.fn(() => 'iPhone'),
  getBundleId: jest.fn(() => 'org.test.app'),
  hasNotch: jest.fn(() => false),
  isEmulator: jest.fn(() => Promise.resolve(false)),
}))

// mock initProviders to avoid creating real ethers providers for each test
jest.mock('wallet/src/features/providers/saga')

// Mock WalletConnect v2 packages
jest.mock('@reown/walletkit', () => ({
  WalletKit: {
    init: () => ({
      on: jest.fn(),
      getActiveSessions: () => [],
      getPendingSessionProposals: () => [],
      getPendingSessionRequests: () => [],
    }),
  },
}))

jest.mock('@walletconnect/core', () => ({
  Core: jest.fn().mockImplementation(() => ({
    crypto: { getClientId: jest.fn() },
  })),
}))

// Spread actual so `getInternalError`, `INTERNAL_ERRORS`, etc. exist (partial mock omitted them and
// `respondWithError(..., getInternalError(...))` passed `undefined`, dropping `error` from JSON-RPC).
// Wrap a few exports in `jest.fn(actual.*)` so `jest.spyOn(wcUtils, 'parseUri')` in tests still wins over
// direct `import { parseUri }` bindings (see ScanSheet util tests).
jest.mock('@walletconnect/utils', () => {
  const actual = jest.requireActual('@walletconnect/utils')
  return {
    ...actual,
    getSdkError: jest.fn(actual.getSdkError),
    parseUri: jest.fn(actual.parseUri),
    buildApprovedNamespaces: jest.fn(actual.buildApprovedNamespaces),
  }
})

jest.mock('react-native-appsflyer', () => {
  return {
    initSdk: jest.fn(),
  }
})

// NetInfo mock does not export typescript types
const NetInfoStateType = {
  unknown: 'unknown',
  none: 'none',
  cellular: 'cellular',
  wifi: 'wifi',
  bluetooth: 'bluetooth',
  ethernet: 'ethernet',
  wimax: 'wimax',
  vpn: 'vpn',
  other: 'other',
}

jest.mock('@react-native-community/netinfo', () => ({ ...mockRNCNetInfo, NetInfoStateType }))

// Do not mock `uniswap/.../sdk/statsig`: spreading `requireActual` breaks `StatsigClient` as a constructor
// and replaces real gate behavior with stubs. Use `StatsigTestProvider` (RTL) or
// `primeStatsigGatesForUnitTest` (sagas) instead. `statsig.ts` / `statsig.native.ts` already use noop /
// test overrides when appropriate.

jest.mock('uniswap/src/features/gating/hooks', () => {
  const real = jest.requireActual('uniswap/src/features/gating/hooks')
  return {
    ...real,
    useDynamicConfigValue: (_config, _key, defaultValue, _customTypeGuard) => defaultValue,
  }
})

// TODO: Remove this mock after mocks in jest-expo are fixed
// (see the issue: https://github.com/expo/expo/issues/26893)
jest.mock(
  'expo-web-browser',
  () => ({
    __esModule: true,
    openBrowserAsync: jest.fn(async () => ({ type: 'opened' })),
    dismissBrowser: jest.fn(),
    maybeCompleteAuthSession: jest.fn(() => ({ type: 'success' })),
  }),
  { virtual: true },
)

global.__DEV__ = false
