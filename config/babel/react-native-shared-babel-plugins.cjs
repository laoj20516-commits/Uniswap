'use strict'

/**
 * Production-only: strip `console.*` in RN / Metro bundles (`transform-remove-console`).
 * Shared by `apps/mobile` and `react-native-package-babel.cjs`.
 *
 * @param {{ inProduction?: boolean }} [opts] — pass `inProduction` from the caller (same as existing
 *   `NODE_ENV === 'production'` checks); if omitted, uses `process.env.NODE_ENV === 'production'`.
 * @returns {import('@babel/core').PluginItem[]}
 */
function getReactNativeBabelProductionPlugins(opts) {
  const prod = opts?.inProduction ?? process.env.NODE_ENV === 'production'
  return prod ? ['transform-remove-console'] : []
}

/**
 * Babel plugin **tail** shared by:
 * - `apps/mobile/babel.config.js` (after Tamagui + `module-resolver` in non-test)
 * - `config/babel/react-native-package-babel.cjs` (`packages/uniswap`, `packages/wallet`)
 *
 * **Order contract** (do not reorder without checking Metro / Jest / Reanimated):
 * 1. `module:react-native-dotenv`
 * 2. `transform-inline-environment-variables`
 * 3. Babel proposal plugins (logical assignment, numeric separator, export namespace)
 * 4. `react-native-reanimated/plugin` — **must stay last** in this chain
 *
 * Presets (`babel-preset-expo` vs `module:@react-native/babel-preset`) stay in each caller.
 *
 * @returns {import('@babel/core').PluginItem[]}
 */
function getReactNativeSharedBabelPluginTail() {
  return [
    [
      'module:react-native-dotenv',
      {
        moduleName: 'react-native-dotenv',
        path: '../../.env.defaults',
        safe: true,
        allowUndefined: false,
      },
    ],
    'transform-inline-environment-variables',
    '@babel/plugin-proposal-logical-assignment-operators',
    '@babel/plugin-proposal-numeric-separator',
    '@babel/plugin-proposal-export-namespace-from',
    [
      'react-native-reanimated/plugin',
      {
        globals: ['__scanCodes', '__scanOCR'],
      },
    ],
  ]
}

module.exports = {
  getReactNativeBabelProductionPlugins,
  getReactNativeSharedBabelPluginTail,
}
