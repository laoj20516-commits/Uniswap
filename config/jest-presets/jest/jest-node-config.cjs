/* eslint-env node */
/** Minimal Jest config for Node-only unit tests of preset helpers (e.g. `jest-cache-directory.cjs`). */

const { withJestGlobals } = require('./with-jest-globals.cjs')

module.exports = withJestGlobals({
  rootDir: __dirname,
  testEnvironment: 'node',
  testMatch: ['**/*.test.cjs'],
})
