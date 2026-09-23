/* eslint-env node, es2020 */
'use strict'

// The app installs `react-native-url-polyfill` from `src/polyfills` because RN ships a partial `URL` whose
// `URLSearchParams.get` throws "not implemented". Tests install the same implementation so module-scope code
// (e.g. `FlashbotsRpcProvider`'s `searchParams.set`) sees a complete `URL` from the first `setupFiles` pass.
//
// RN's own registration is handled by the `../Blob/URL` mapping in `jest.config.cjs`, so nothing clobbers
// these globals later; see `src/test/mocks/react-native-blob-url.cjs`.
const { URL, URLSearchParams } = require('react-native-url-polyfill')

for (const [name, value] of [
  ['URL', URL],
  ['URLSearchParams', URLSearchParams],
]) {
  // RN's `polyfillGlobal` leaves a getter-only property behind, which plain assignment cannot overwrite.
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
}
