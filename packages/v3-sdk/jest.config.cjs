/**
 * Overrides tsdx default Jest config merged in `tsdx test`.
 * Removes deprecated `testURL` (Jest 29+) in favor of `testEnvironmentOptions.url`.
 */
const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

module.exports = withJestGlobals({
  testEnvironment: 'node',
  testEnvironmentOptions: {
    url: 'http://localhost',
  },
  // Shallow merge from this file runs last; omit deprecated field from serialized config.
  testURL: undefined,
})
