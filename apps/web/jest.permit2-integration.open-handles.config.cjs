/* eslint-env node */
/**
 * Leak detection for `*.permit2-integration.test.*` (second stage of `yarn test` / `test:open-handles`).
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test'

const base = require('./jest.config.permit2-integration.cjs')

module.exports = {
  ...base,
  forceExit: false,
  openHandlesTimeout: 120000,
}
