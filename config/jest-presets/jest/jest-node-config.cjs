/* eslint-env node */
/** Minimal Jest config for Node-only unit tests of preset helpers (e.g. `jest-cache-directory.cjs`). */

module.exports = {
  rootDir: __dirname,
  testEnvironment: 'node',
  testMatch: ['**/*.test.cjs'],
}
