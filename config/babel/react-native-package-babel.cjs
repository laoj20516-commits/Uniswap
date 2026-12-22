'use strict'

const {
  getReactNativeBabelProductionPlugins,
  getReactNativeSharedBabelPluginTail,
} = require('./react-native-shared-babel-plugins.cjs')

/**
 * Shared Babel config for **`packages/uniswap`** and **`packages/wallet`** (Jest / Metro-style RN builds).
 *
 * Uses {@link getReactNativeSharedBabelPluginTail} for the dotenv → reanimated chain; preset is
 * `module:@react-native/babel-preset` (not Expo — see `apps/mobile`).
 *
 * @param {import('@babel/core').ConfigAPI} api
 */
module.exports = function reactNativePackageBabel(api) {
  const { NODE_ENV } = process.env
  const inProduction = NODE_ENV === 'production'

  api.cache.using(() => process.env.NODE_ENV)

  const plugins = [
    ...getReactNativeBabelProductionPlugins({ inProduction }),
    ...getReactNativeSharedBabelPluginTail(),
  ]

  return {
    presets: ['module:@react-native/babel-preset'],
    plugins,
  }
}
