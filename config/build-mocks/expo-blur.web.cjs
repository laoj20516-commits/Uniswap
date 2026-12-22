'use strict'

/**
 * Shared web/extension stub for `expo-blur` when the real package’s web bundle is not wired in the
 * bundler (JSX in node_modules, loader gaps). Used by `apps/extension` webpack `resolve.alias` and
 * optionally by Jest `moduleNameMapper` (e.g. `apps/mobile`).
 *
 * Prefer this over per-app `__mocks__/expo-blur.js` duplicates.
 */
const React = require('react')

function BlurView(props) {
  return React.createElement('div', props)
}

module.exports = {
  BlurView,
  default: BlurView,
}
