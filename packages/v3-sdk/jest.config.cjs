const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

/** @type {import('jest').Config} */
module.exports = withJestGlobals({
  testEnvironment: 'node',
  testEnvironmentOptions: {
    url: 'http://localhost/',
  },
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: false,
        tsconfig: 'tsconfig.json',
      },
    ],
  },
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  forceExit: process.env.CI === 'true' || process.env.JEST_FORCE_EXIT === '1',
})
