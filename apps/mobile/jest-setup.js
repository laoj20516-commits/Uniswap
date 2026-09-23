// Setups and mocks can go here
// For example: https://reactnavigation.org/docs/testing/

import crypto from 'crypto'

// Avoid `import 'core-js'` (v2 full bundle): it replaces global `Promise` and can prevent
// `redux-saga` / `redux-saga-test-plan` task promises (`toPromise`, `expectSaga().run()`)
// from ever settling in Jest. Node provides `setImmediate`; RN Jest uses a Node-like env.
import 'utilities/jest-package-mocks.cjs'
import 'uniswap/jest-package-mocks'
import 'wallet/jest-package-mocks'
import 'ui/jest-package-mocks.cjs'

import 'uniswap/src/i18n' // Uses real translations for tests (upstream: index.ts → i18n-setup)

require('react-native-reanimated').setUpTests()

// `react-native/jest/setup.js` sets `AppState.currentState` to `jest.fn()`; `appStateSlice` uses it in
// `initialState` and RTK serializable check + persistence treat it as non-serializable.
Object.defineProperty(AppState, 'currentState', {
  configurable: true,
  enumerable: true,
  writable: true,
  value: 'active',
})

import mockRNCNetInfo from '@react-native-community/netinfo/jest/netinfo-mock.js'
import { AppState } from 'react-native'

jest.mock('@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery', () => {})

// ESM-only protobuf bundle; Jest would need transform + allowlist. Stub message types used by REST fixtures.
jest.mock('@uniswap/client-explore/dist/uniswap/explore/v1/service_pb', () => ({
  ExploreStatsResponse: { fromJson: (data) => data },
  ProtocolStatsResponse: { fromJson: (data) => data },
  TokenRankingsResponse: { fromJson: (data) => data },
}))

jest.mock('@walletconnect/react-native-compat', () => ({}))

// `send.native.ts` calls into this module; the default `analytics` stub throws `PlatformSplitStubError` on
// `sendEvent`, which breaks `redux-saga-test-plan` `call(sendAnalyticsEvent, ...)` expectations (hang → timeout).
jest.mock('utilities/src/telemetry/analytics/analytics', () => ({
  __esModule: true,
  analytics: {
    init: jest.fn(() => Promise.resolve()),
    setAllowAnalytics: jest.fn(() => Promise.resolve()),
    setTestnetMode: jest.fn(),
    sendEvent: jest.fn(),
    flushEvents: jest.fn(),
    setUserProperty: jest.fn(),
  },
  getAnalyticsAtomDirect: jest.fn(() => Promise.resolve(false)),
}))

// Mock OneSignal package
jest.mock('react-native-onesignal', () => {
  return {
    OneSignal: {
      Debug: {
        setLogLevel: jest.fn(),
      },
      initialize: jest.fn(),
      Notifications: {
        addEventListener: jest.fn(),
        requestPermission: jest.fn(),
      },
      User: {
        addTag: jest.fn(),
        addTags: jest.fn(),
        getOnesignalId: jest.fn(() => 'dummyUserId'),
        pushSubscription: {
          getTokenAsync: jest.fn(() => 'dummyPushToken'),
        }
      },
    }
  }
})

jest.mock('react-native-appsflyer', () => {
  return {
    initSdk: jest.fn(),
  }
})

jest.mock('react-native-permissions', () => ({}))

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

jest.mock('@react-navigation/elements', () => ({
  useHeaderHeight: jest.fn().mockImplementation(() => 200),
}))

jest.mock('react-native/Libraries/Share/Share', () => ({
  share: jest.fn(),
}))

jest.mock('@react-native-firebase/auth', () => () => ({
  signInAnonymously: jest.fn(),
}))

jest.mock('react-native/Libraries/Linking/Linking', () => ({
  openURL: jest.fn(),
  addEventListener: jest.fn(),
  removeEventListener: jest.fn(),
  canOpenURL: jest.fn(),
  getInitialURL: jest.fn(),
}))

jest.mock("react-native-bootsplash", () => {
  return {
    hide: jest.fn().mockResolvedValue(),
    isVisible: jest.fn().mockResolvedValue(false),
    useHideAnimation: jest.fn().mockReturnValue({
      container: {},
      logo: { source: 0 },
      brand: { source: 0 },
    }),
  };
});

// Same as `packages/wallet/jest-setup.js`: avoid `jest.now()` after teardown in stray rAF callbacks.
// Bind real timers at load time so `jest.useFakeTimers()` / RTL cleanup cannot replace `setTimeout`
// with a non-function and break subsequent suites (see CloseButton second test hang).
const __nativeSetTimeout = global.setTimeout.bind(global)
const __nativeClearTimeout = global.clearTimeout.bind(global)
global.requestAnimationFrame = function requestAnimationFrame(cb) {
  return __nativeSetTimeout(() => cb(Date.now()), 0)
}
global.cancelAnimationFrame = function cancelAnimationFrame(id) {
  __nativeClearTimeout(id)
}

Object.defineProperty(global, 'crypto', {
  value: {
    getRandomValues: (arr) => crypto.randomBytes(arr.length),
    subtle: crypto.webcrypto.subtle,
  },
})
