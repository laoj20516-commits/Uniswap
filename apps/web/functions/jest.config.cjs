/* eslint-env node */
/**
 * Cloud Functions Jest（原 `jest.config.json`）。统一经 `withJestGlobals` 合并 `config/jest-presets/jest/globals.js`。
 */
const path = require('path')
const { withJestGlobals } = require('../../../config/jest-presets/jest/with-jest-globals.cjs')

module.exports = withJestGlobals({
  globalSetup: '<rootDir>/jest.globalSetup.cjs',
  globalTeardown: '<rootDir>/jest.globalTeardown.cjs',
  setupFilesAfterEnv: [
    '<rootDir>/../../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    '<rootDir>/setupAfterEnv.ts',
  ],
  moduleNameMapper: {
    '^shared-cloud/(.*)$': '<rootDir>/../src/shared-cloud/$1',
    '^utils/(.*)$': '<rootDir>/utils/$1',
  },
  preset: 'ts-jest',
  transform: {
    '^.+\\.(ts|tsx)?$': 'ts-jest',
    '^.+\\.(js|jsx)$': 'babel-jest',
  },
  testTimeout: 360000,
  cacheDirectory: path.join(__dirname, '../node_modules/.cache/cloud-jest'),
})
