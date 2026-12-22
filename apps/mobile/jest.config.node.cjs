'use strict'

/**
 * Mobile app Jest config: **`testEnvironment: 'node'`** (no `jest-expo` / RN test env).
 *
 * Use for suites that need **redux-saga `runSaga` / `call` effects** to finish reliably (RN Jest can hang
 * on `yield call(...)`). Name tests `*.node.test.ts` / `*.node.test.tsx`.
 *
 * Run: `yarn test:node` only, or full mobile unit tests via `yarn test` (RN + Node; see `apps/mobile/package.json`).
 *
 * Default `jest.config.cjs` **ignores** `*.node.test.*` so those files are not executed twice.
 */
const path = require('path')
const presetShared = require('../../config/jest-presets/jest/jest-preset-shared')
const {
  resolveMobileAppJestCacheDirectory,
} = require('../../config/jest-presets/jest/mobile-jest-cache-directory.cjs')

const mobileRoot = __dirname
const repoRoot = path.join(mobileRoot, '../..')

/** @type {import('jest').Config} */
module.exports = {
  ...presetShared,
  displayName: 'Mobile (Node)',
  testEnvironment: 'node',
  cacheDirectory: path.join(resolveMobileAppJestCacheDirectory(mobileRoot), 'jest-node-runtime'),
  testTimeout: 30000,
  preset: 'ts-jest',
  // Do not prefer `react-native` export condition here — keeps `uniswap/.../sdk/statsig.ts` (not `.native`)
  // aligned with `primeStatsigGatesForUnitTest` + `getFeatureFlag` in saga tests.
  testEnvironmentOptions: {},
  testMatch: ['**/*.node.test.ts', '**/*.node.test.tsx'],
  // Node saga tests: shared preset `setup.js` (RN mocks) is still safe under `testEnvironment: 'node'`.
  setupFiles: [...(presetShared.setupFiles ?? [])],
  setupFilesAfterEnv: [
    ...(presetShared.setupFilesAfterEnv ?? []),
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
  ],
  moduleNameMapper: {
    // Must precede preset `^src/(.*)$` (first match wins).
    '^src/features/walletConnect/api$': '<rootDir>/src/test/mocks/walletConnect-api.node.ts',
    ...presetShared.moduleNameMapper,
    '^react-redux$': path.join(repoRoot, 'node_modules/react-redux'),
    '^utilities/src/platform$': '<rootDir>/src/test/mocks/utilities-platform.ts',
    '^react-native-gesture-handler$': '<rootDir>/src/test/mocks/react-native-gesture-handler.ts',
    '^expo-blur$': path.join(mobileRoot, '../../config/build-mocks/expo-blur.web.cjs'),
    '^expo-linear-gradient$': '<rootDir>/src/test/mocks/expo-linear-gradient.ts',
    '^ui/src/components/icons$': '<rootDir>/src/test/mocks/ui-icons.cjs',
    '^uniswap/(.*)$': '<rootDir>/../../packages/uniswap/$1',
    '^utilities/(.*)$': '<rootDir>/../../packages/utilities/$1',
    '^wallet/(.*)$': '<rootDir>/../../packages/wallet/$1',
    '^ui/(.*)$': '<rootDir>/../../packages/ui/$1',
  },
  resolver: path.join(mobileRoot, '../../packages/wallet/jest-permit2-resolver.cjs'),
  openHandlesTimeout: 2000,
}
