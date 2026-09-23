/* eslint-env node */
/**
 * Cloud Functions Jest (`yarn test:cloud`). Merges monorepo `globals.js` via `withJestGlobals`.
 */
const { withJestGlobals } = require('../../../config/jest-presets/jest/with-jest-globals.cjs')
const { createCloudJestBaseConfig } = require('./jest.cloudBaseConfig.cjs')

module.exports = withJestGlobals(
  createCloudJestBaseConfig({
    globalSetup: '<rootDir>/jest.globalSetup.cjs',
    globalTeardown: '<rootDir>/jest.globalTeardown.cjs',
    displayName: 'cloud-functions',
  }),
)
