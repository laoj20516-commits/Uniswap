// Setups and mocks can go here
// For example: https://reactnavigation.org/docs/testing/

import crypto from 'crypto'

import 'core-js' // necessary so setImmediate works in tests
import 'utilities/jest-package-mocks.cjs'
import 'uniswap/jest-package-mocks'
import 'wallet/jest-package-mocks'
import 'ui/jest-package-mocks.cjs'

import 'uniswap/src/i18n' // Uses real translations for tests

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
global.requestAnimationFrame = function requestAnimationFrame(cb) {
  return setTimeout(() => cb(Date.now()), 0)
}
global.cancelAnimationFrame = function cancelAnimationFrame(id) {
  clearTimeout(id)
}

Object.defineProperty(global, 'crypto', {
  value: {
    getRandomValues: (arr) => crypto.randomBytes(arr.length),
    subtle: crypto.webcrypto.subtle,
  },
})
