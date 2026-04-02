// Sets up global.chrome in jest environment
//
const storage = require('mem-storage-area')
const mockRNCNetInfo = require('@react-native-community/netinfo/jest/netinfo-mock.js')
const mockAsyncStorage = require('@react-native-async-storage/async-storage/jest/async-storage-mock')
const { TextEncoder, TextDecoder } = require('util')
const timers = require('timers')
const originalConsoleWarn = console.warn.bind(console)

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
if (!global.__fbBatchedBridgeConfig) {
  global.__fbBatchedBridgeConfig = {
    remoteModuleConfig: [],
    localModulesConfig: [],
  }
}
jest.mock('react-native-reanimated', () => {
  const Reanimated = {
    default: {
      call: () => {},
      createAnimatedComponent: (Component) => Component,
    },
    createAnimatedComponent: (Component) => Component,
    useSharedValue: (initial) => ({ value: initial }),
    useAnimatedStyle: (updater) => updater(),
    useDerivedValue: (updater) => ({ value: updater() }),
    useAnimatedProps: (updater) => updater(),
    useAnimatedReaction: jest.fn(),
    useAnimatedScrollHandler: jest.fn(),
    withTiming: (value) => value,
    withSpring: (value) => value,
    withDelay: (_delay, value) => value,
    withRepeat: (value) => value,
    withSequence: (...values) => values[values.length - 1],
    cancelAnimation: jest.fn(),
    runOnJS: (fn) => fn,
    runOnUI: (fn) => fn,
    addWhitelistedUIProps: jest.fn(),
    addWhitelistedNativeProps: jest.fn(),
    interpolate: jest.fn((value) => value),
    interpolateColor: jest.fn(() => '#000000'),
    Easing: {
      linear: jest.fn((v) => v),
      ease: jest.fn((v) => v),
      in: jest.fn((v) => v),
      out: jest.fn((v) => v),
      inOut: jest.fn((v) => v),
      bezier: jest.fn(() => jest.fn((v) => v)),
    },
  }
  return Reanimated
})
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

global.chrome = {
  storage: {
    ...storage, // mem-storage-area is a reimplementation of chrome.storage in memory
    session: {
      set: jest.fn(),
      get: jest.fn(),
    },
  },
  runtime: {
    getURL: (path) => `chrome/path/to/${path}`,
  },
}

// Setup Async Storage mocking: https://react-native-async-storage.github.io/async-storage/docs/advanced/jest/
jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage)

// Mock redux-persist due to type issue in CI
// https://github.com/rt2zz/redux-persist/issues/1243#issuecomment-692609748
jest.mock('redux-persist', () => {
  const real = jest.requireActual('redux-persist')
  return {
    ...real,
    persistReducer: jest.fn().mockImplementation((config, reducers) => reducers),
  }
})

// Mock expo clipboard lib due to native deps
jest.mock('expo-clipboard', () => ({
  setString: jest.fn(),
  setStringAsync: jest.fn(),
  getStringAsync: () => Promise.resolve(),
}))
jest.mock('expo-blur', () => ({ BlurView: {} }))
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: jest.fn(),
}))
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => 'ExpoLinearGradient' }))
jest.mock('expo-screen-capture', () => ({ addScreenshotListener: jest.fn() }))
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

jest.mock('@walletconnect/utils', () => ({
  getSdkError: jest.fn(),
  parseUri: jest.fn(),
  buildApprovedNamespaces: jest.fn(),
}))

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

jest.mock('uniswap/src/features/gating/sdk/statsig', () => {
  const real = jest.requireActual('uniswap/src/features/gating/sdk/statsig')
  const StatsigMock = {
    ...real,
    useGate: () => {
      return {
        isLoading: false,
        value: false,
      }
    },
    useConfig: () => {
      return {}
    },

    Statsig: {
      checkGate: () => false,
      getConfig: () => {
        return {
          get: (_name, fallback) => fallback,
          getValue: (_name, fallback) => fallback,
        }
      },
    },
  }
  return StatsigMock
})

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
