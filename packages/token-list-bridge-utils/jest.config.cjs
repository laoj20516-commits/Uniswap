'use strict'

const path = require('path')
const { resolveJestCacheDirectory } = require('../../config/jest-presets/jest/jest-cache-directory.cjs')
const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

// Yarn may leave an incomplete `packages/token-list-bridge-utils/node_modules/ts-jest` (no dist/);
// Jest resolves `ts-jest` relative to this package first → tests run untransformed. Pin to repo root.
const tsJestRoot = path.join(__dirname, '../../node_modules/ts-jest')

/** @type {import('jest').Config} */
module.exports = withJestGlobals({
  displayName: 'token-list-bridge-utils',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/INPUT_URL/', '/dist/'],
  cacheDirectory: resolveJestCacheDirectory({
    fallbackCacheDirectory: path.join(__dirname, 'node_modules', '.cache', 'jest'),
    windowsTempSubdir: 'token-list-bridge-utils-jest-cache',
  }),
  transform: {
    '^.+\\.tsx?$': [
      tsJestRoot,
      {
        tsconfig: '<rootDir>/tsconfig.jest.json',
        useESM: false,
      },
    ],
  },
  moduleFileExtensions: ['ts', 'js', 'json'],
  moduleNameMapper: {
    // NodeNext-style `./foo.js` in TS sources → resolve to `.ts` (same idea as backend jest-preset).
    '^(\\.{1,2}/.*)\\.js$': '$1',
    // lodash-es ESM subpaths → lodash CJS (see backend jest-preset).
    '^lodash-es/(.*)$': 'lodash/$1',
  },
})
