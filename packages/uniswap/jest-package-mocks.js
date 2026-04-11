/**
 * Common mocks for this package. This file is intended to be imported in the jest-setup.js file of the package.
 *
 * Notes:
 * * Try not to add test specific mocks here.
 * * Be wary of the import order.
 * * mocks can be overridden
 */

// Hoisted mock: `createApiClient` pulls `getVersionHeader.native` → `react-native-device-info`.
// ModuleNameMapper in app Jest configs does not always apply to resolutions from `packages/uniswap`.
jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: {
    getUniqueId: jest.fn(() => 'test-device-id'),
    getVersion: jest.fn(() => '1.0.0'),
    getBuildNumber: jest.fn(() => '1'),
    getSystemName: jest.fn(() => 'iOS'),
    getSystemVersion: jest.fn(() => '18.0'),
    getModel: jest.fn(() => 'iPhone'),
    getBundleId: jest.fn(() => 'org.test.app'),
    getApiLevel: jest.fn(async () => 33),
    hasNotch: jest.fn(() => false),
    isEmulator: jest.fn(async () => false),
    isEmulatorSync: jest.fn(() => false),
    isTablet: jest.fn(() => false),
  },
}))

import '@shopify/react-native-skia/jestSetup'
import mockRNLocalize from 'react-native-localize/mock'
import { mockLocalizationContext } from 'uniswap/src/test/mocks/locale'
import { mockSharedPersistQueryClientProvider } from 'uniswap/src/test/mocks/mockSharedPersistQueryClientProvider'

jest.mock('react-native-localize', () => mockRNLocalize)
jest.mock('uniswap/src/features/language/LocalizationContext', () => mockLocalizationContext({}))
jest.mock('uniswap/src/data/apiClients/SharedPersistQueryClientProvider', () => mockSharedPersistQueryClientProvider)

jest.mock('uniswap/src/features/gating/sdk/statsig', () => {
  const actualStatsig = jest.requireActual('uniswap/src/features/gating/sdk/statsig')
  return {
    ...actualStatsig,
    useClientAsyncInit: jest.fn(() => ({
      client: null,
      isLoading: true,
    })),
  }
})
