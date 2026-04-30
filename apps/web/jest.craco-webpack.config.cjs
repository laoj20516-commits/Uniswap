/* eslint-env node */
/**
 * Optional lightweight Jest config for `craco.webpack.configure` integration tests:
 * skips `setupFilesAfterEnv` (faster, no RTL/i18n/nock bootstrap). Default `jest.config.cjs` also runs this file.
 *
 * Run: `npx jest --config jest.craco-webpack.config.cjs src/craco/craco.webpack.configure.integration.test.ts`
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test'

const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  testEnvironment: 'node',
  setupFilesAfterEnv: [],
}
