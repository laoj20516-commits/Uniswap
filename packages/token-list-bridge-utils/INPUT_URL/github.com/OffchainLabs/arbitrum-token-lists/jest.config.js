const { withJestGlobals } = require('../../../../../../config/jest-presets/jest/with-jest-globals.cjs')

module.exports = withJestGlobals({
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/src/setupTests.ts'],
})
