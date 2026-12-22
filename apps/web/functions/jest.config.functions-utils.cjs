/* eslint-env node */
/**
 * Pure utils Cloud Functions tests (`yarn test:cloud:utils`) — no `jest.globalSetup` (no :3000 dev server).
 */
const path = require('path')
const { withJestGlobals } = require('../../../config/jest-presets/jest/with-jest-globals.cjs')
const { resolveJestCacheDirectory } = require('../../../config/jest-presets/jest/jest-cache-directory.cjs')
const { createCloudJestBaseConfig } = require('./jest.cloudBaseConfig.cjs')

module.exports = withJestGlobals(
  createCloudJestBaseConfig({
    displayName: 'cloud-functions-utils',
    testMatch: [
      '<rootDir>/utils/**/*.test.ts',
      '<rootDir>/test-utils/**/*.test.ts',
      '<rootDir>/_middleware.test.ts',
    ],
    testPathIgnorePatterns: ['\\.live\\.test\\.ts$'],
    testTimeout: 30_000,
    cacheDirectory: resolveJestCacheDirectory({
      packageRootDir: path.join(__dirname, '..'),
      cacheSubdir: 'cloud-functions-utils-jest',
    }),
  }),
)
