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

jest.mock('ui/src/hooks/useDeviceInsets', () => jest.requireActual('ui/src/hooks/useDeviceInsets.web.ts'))
