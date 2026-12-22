/** @type {import('@ts-jest/dist/types').InitialOptionsTsJest} */
const path = require('path')
const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

module.exports = withJestGlobals({
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/scripts/load-package-env-jest.cjs'],
  setupFilesAfterEnv: ['<rootDir>/test/jest-setup.ts'],
  // permit2-sdk 源码使用 `./foo.js`（NodeNext）；Jest 无法解析相对 `.js` → 需与 apps/web、packages/uniswap 相同的 resolver
  resolver: path.join(__dirname, '../../apps/web/jest-permit2-resolver.cjs'),
  moduleFileExtensions: ['js', 'jsx', 'ts', 'tsx', 'json', 'node', 'd.ts'],
  /**
   * @dev use this if we have multiple integration test files
   */
  // testEnvironment: "jest-environment-hardhat"
})
