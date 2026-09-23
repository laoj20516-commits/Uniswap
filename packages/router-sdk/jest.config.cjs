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
        // Must include Jest types (not Chai). Main tsconfig.json pins types: ["node","jest"].
        tsconfig: 'tsconfig.json',
      },
    ],
  },
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  forceExit: process.env.CI === 'true' || process.env.JEST_FORCE_EXIT === '1',
})
