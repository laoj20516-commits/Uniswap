'use strict'

/**
 * Options for **`@tamagui/babel-plugin`** (mobile / Metro only — not used by `packages/uniswap|wallet` Jest).
 *
 * `config` is repo-relative from the app root (`apps/mobile`) when Metro runs; matches prior inline
 * `babel.config.js` values.
 */
const tamaguiBabelPluginOptions = {
  components: ['ui'],
  config: '../../packages/ui/src/tamagui.config.ts',
}

/**
 * @returns {import('@babel/core').PluginItem}
 */
function getTamaguiBabelPluginTuple() {
  return ['@tamagui/babel-plugin', tamaguiBabelPluginOptions]
}

module.exports = {
  tamaguiBabelPluginOptions,
  getTamaguiBabelPluginTuple,
}
