/**
 * Single source of truth for `@shopify/react-native-skia` Jest manual mock (Node/CJS).
 *
 * - `createShopifyReactNativeSkiaManualMock` is used by `jest-package-mocks.cjs`.
 * - `config/jest-presets/jest/mocks/@shopify/react-native-skia.cjs` re-exports the same factory for `moduleNameMapper`.
 * - `assertSkiaManualMockContract` is used by `packages/uniswap/src/test/react-native-skia-jest-transpile.test.ts`
 *   when `JEST_MOCK_REACT_NATIVE_SKIA` is not `false`.
 *
 * Keep exports in sync: add a new mock field here, then contract tests stay green.
 */

'use strict'

/**
 * @returns {ReadonlyArray<string>}
 */
function getShopifyReactNativeSkiaManualMockTopLevelKeys() {
  return Object.freeze([
    'Canvas',
    'Circle',
    'Group',
    'Path',
    'Image',
    'Paint',
    'Skia',
    'useImage',
    'useValue',
  ])
}

function createShopifyReactNativeSkiaManualMock() {
  const React = require('react')
  const { View } = require('react-native')
  const Stub = React.forwardRef((props, ref) => React.createElement(View, { ...props, ref }))
  return {
    Canvas: Stub,
    Circle: Stub,
    Group: Stub,
    Path: Stub,
    Image: Stub,
    Paint: Stub,
    Skia: { Path: { Make: () => ({}) } },
    useImage: () => null,
    useValue: () => ({ current: 0 }),
  }
}

/**
 * @param {Record<string, unknown>} mod - result of `require('@shopify/react-native-skia')`
 */
function assertSkiaManualMockContract(mod) {
  if (!mod || typeof mod !== 'object') {
    throw new Error('@shopify/react-native-skia manual mock contract: module is not an object')
  }
  for (const key of getShopifyReactNativeSkiaManualMockTopLevelKeys()) {
    if (mod[key] === undefined) {
      throw new Error(`@shopify/react-native-skia manual mock contract: missing export "${key}"`)
    }
  }
  const skia = mod.Skia
  if (skia === null || typeof skia !== 'object') {
    throw new Error(
      '@shopify/react-native-skia manual mock contract: Skia must be a non-null object',
    )
  }
  const path = skia.Path
  if (path === null || typeof path !== 'object') {
    throw new Error(
      '@shopify/react-native-skia manual mock contract: Skia.Path must be a non-null object',
    )
  }
  if (typeof path.Make !== 'function') {
    throw new Error(
      '@shopify/react-native-skia manual mock contract: Skia.Path.Make must be a function',
    )
  }
  if (typeof mod.useImage !== 'function') {
    throw new Error('@shopify/react-native-skia manual mock contract: useImage must be a function')
  }
  if (typeof mod.useValue !== 'function') {
    throw new Error('@shopify/react-native-skia manual mock contract: useValue must be a function')
  }
}

module.exports = {
  createShopifyReactNativeSkiaManualMock,
  assertSkiaManualMockContract,
  getShopifyReactNativeSkiaManualMockTopLevelKeys,
}
