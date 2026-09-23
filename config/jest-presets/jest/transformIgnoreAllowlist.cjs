'use strict'

/**
 * Single source of truth for the `node_modules/(?!(...))/` allow-list consumed by Jest's
 * `transformIgnorePatterns`. Packages listed here are run through `babel-jest` like first-party code.
 *
 * Layering analog (same idea as `packages/eslint-config/restrictedImports.js` and `base.js → native.js`):
 * - `jest-preset-shared.js` calls `buildTransformIgnorePatterns()` with no extras to produce the
 *   **default** monorepo-wide allow-list. Only packages that are loaded by **most** workspaces belong
 *   in `DEFAULT_TRANSFORM_ALLOWLIST` — every consumer pays the babel-jest cost.
 * - Individual package configs that need to transform **additional** ESM packages opt-in with
 *   `buildTransformIgnorePatterns(['extra-package'])` after the preset spread, so only that workspace
 *   pays the cost.
 *
 * Each entry is a regex fragment that begins immediately after `node_modules/`. Scoped names work
 * (e.g. `@walletconnect`). Anchor or fence further only if the fragment is ambiguous.
 *
 * Common reasons a package belongs in `DEFAULT_TRANSFORM_ALLOWLIST`:
 *  1. Native-only modules that ship untranspiled JSX / Flow, loaded by every RN-style workspace.
 *  2. ESM-only `dist/esm/*.{js,mjs}` artifacts that Jest's CJS sandbox cannot evaluate without
 *     babel-jest transformation, and that are loaded across multiple workspaces.
 *
 * For **single-workspace** ESM transforms (e.g. a regression-test-only ESM dist),
 * prefer `buildTransformIgnorePatterns([...])` at that workspace's `jest.config` rather than expanding
 * the global default.
 */

const DEFAULT_TRANSFORM_ALLOWLIST = Object.freeze([
  // React Native + RN-web + community RN libs
  'react-native',
  'react-native-web',
  'react-native-modal-selector',
  'react-native-modal-datetime-picker',
  'react-native-image-colors',
  'react-native-reanimated',
  'react-native-safe-area-context',
  'react-native-localize',
  'react-native-webview',
  'react-native-qrcode-svg',
  'react-native-modal',
  'react-native-animatable',
  'react-native-masked-view',
  'react-native-url-polyfill',
  'react-native-context-menu-view',
  'react-native-wagmi-charts',
  'react-native-markdown-display',
  'react-native-redash',
  'react-native-image-picker',
  '@react-native',
  '@react-native-masked-view',
  '@react-native-firebase',
  '@react-native-community/datetimepicker',

  // Expo + Storybook RN
  '@storybook/react-native',
  'expo.*',

  // Statsig SDKs
  '@statsig-js/js-client',
  '@statsig/react-native-bindings',
  '@statsig/react-bindings',
  '@statsig/js-local-overrides',

  // Uniswap protocol clients (ESM dist)
  '@uniswap/client-embeddedwallet',
  '@uniswap/client-search',
  '@uniswap/client-explore',

  // Misc untranspiled / ESM artifacts
  'uuid',
  'moti',
  'wagmi',
  'viem',
  'redux-persist',
  'rn-qr-generator',
  '@walletconnect',
  '@gorhom',
  'd3-(array|color|format|interpolate|path|scale|shape|time-format|time)',
  'internmap',
  '@shopify/react-native-skia',
  '@datadog/mobile-react-native',
])

/**
 * Build the value for Jest's `transformIgnorePatterns`.
 *
 * @param {ReadonlyArray<string>} [extra] Optional package allow-list extensions (e.g. test-only ESM deps).
 * @returns {string[]} Single-element array — the standard shape Jest expects.
 */
function buildTransformIgnorePatterns(extra) {
  const items = [...DEFAULT_TRANSFORM_ALLOWLIST, ...(extra ?? [])]
  return [`node_modules/(?!(${items.join('|')})/)`]
}

module.exports = {
  DEFAULT_TRANSFORM_ALLOWLIST,
  buildTransformIgnorePatterns,
}
