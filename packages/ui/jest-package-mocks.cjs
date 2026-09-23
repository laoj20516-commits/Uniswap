/**
 * Common mocks for this package. Intended for jest-setup (`import 'ui/jest-package-mocks.cjs'`).
 * .cjs so Jest can load this package under `"type": "module"` without ESM/CJS mismatch.
 *
 * Notes:
 * * Try not to add test specific mocks here.
 * * Be wary of the import order.
 * * mocks can be overridden
 */

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: jest.fn().mockImplementation(() => ({})),
  useSafeAreaFrame: jest.fn().mockImplementation(() => ({})),
  SafeAreaProvider: jest.fn(({ children }) => children),
}))

jest.mock('ui/src/assets', () => {
  const assets = {
    ...jest.requireActual('ui/src/assets'),
  }

  Object.keys(assets).map((key) => {
    assets[key] = `mock-asset-${key}.png`
  })

  return assets
})

jest.mock('react-native-webview', () => {
  const { View } = require('react-native')
  return {
    WebView: View,
  }
})

// Skia ships ESM under node_modules; Jest/CJS hits it when anything loads `ui/src` → Unicon.
// Opt out (transpile real package via jest-preset `transformIgnorePatterns`): set
// `JEST_MOCK_REACT_NATIVE_SKIA=false` when running Jest. Native bindings may still fail in Node.
//
// Implementation + executable contract: `skia-jest-manual-mock.cjs` (asserted from uniswap Jest test).
const { createShopifyReactNativeSkiaManualMock } = require('./skia-jest-manual-mock.cjs')
if (process.env.JEST_MOCK_REACT_NATIVE_SKIA !== 'false') {
  jest.mock('@shopify/react-native-skia', () => createShopifyReactNativeSkiaManualMock())
}

jest.mock('ui/src/hooks/useDeviceInsets', () =>
  jest.requireActual('ui/src/hooks/useDeviceInsets.web.ts'),
)
