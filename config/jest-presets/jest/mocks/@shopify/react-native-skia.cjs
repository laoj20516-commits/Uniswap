'use strict'

const path = require('path')

/**
 * Delegate to `packages/ui/skia-jest-manual-mock.cjs` (single Skia contract).
 * Wired from `jest-preset.js` `moduleNameMapper` so apps do not duplicate `__mocks__/@shopify/...`.
 */
const { createShopifyReactNativeSkiaManualMock } = require(
  path.join(__dirname, '../../../../../packages/ui/skia-jest-manual-mock.cjs'),
)

module.exports = createShopifyReactNativeSkiaManualMock()
