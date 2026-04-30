/* eslint-env node */
const path = require('path')
const presetShared = require('../../config/jest-presets/jest/jest-preset-shared')
const { resolveMobileAppJestCacheDirectory } = require('../../config/jest-presets/jest/mobile-jest-cache-directory.cjs')

module.exports = {
  ...presetShared,
  // `jest.config.node.cjs` runs `*.node.test.*` under `testEnvironment: 'node'` (redux-saga-friendly).
  testPathIgnorePatterns: [...(presetShared.testPathIgnorePatterns ?? []), '\\.node\\.test\\.'],
  cacheDirectory: resolveMobileAppJestCacheDirectory(__dirname),
  // Saga / migration suites and Windows transform-cache contention need headroom.
  testTimeout: 60000,
  ...(process.platform === 'win32' ? { maxWorkers: '75%' } : {}),
  testEnvironmentOptions: {
    ...presetShared.testEnvironmentOptions,
    customExportConditions: ['react-native'],
  },
  preset: 'jest-expo',
  // Use `jest-preset-shared` (not `jest-preset`) so we do not spread `testEnvironment: 'jsdom'`, which
  // overrides `jest-expo` / RN’s test environment.
  displayName: 'Mobile Wallet',
  collectCoverageFrom: [
    'src/**/*.{js,ts,tsx}',
    '!src/test/**', // test helpers
    '!src/**/*.stories.**',
    '!**/node_modules/**',
  ],
  coverageThreshold: {
    global: {
      lines: 0,
    },
  },
  // `preset: 'jest-expo'` merges `setupFiles` from `react-native` + Expo (RN bridge mocks). Do **not**
  // prepend those paths again — duplicate runs break native mocks. Keep only shared `jest-react-act-env`
  // and app setup after the merged preset entries (see `yarn test --showConfig`).
  setupFiles: [
    ...(presetShared.setupFiles ?? []),
    '<rootDir>/jest-rntl-env.cjs',
    './jest-setup.js',
    '../../node_modules/react-native-gesture-handler/jestSetup.js',
    '<rootDir>/jest-url-polyfill.cjs',
  ],
  setupFilesAfterEnv: [...(presetShared.setupFilesAfterEnv ?? []), '<rootDir>/jest-setup-after-env.js'],
  moduleNameMapper: {
    ...presetShared.moduleNameMapper,
    // Before `^utilities/(.*)$` — stable platform flags without touching RN `Platform` at import time.
    '^utilities/src/platform$': '<rootDir>/src/test/mocks/utilities-platform.ts',
    '^react-native-device-info$': '<rootDir>/src/test/mocks/react-native-device-info.ts',
    '^react-native-gesture-handler$': '<rootDir>/src/test/mocks/react-native-gesture-handler.ts',
    '^expo-blur$': path.join(__dirname, '../../config/build-mocks/expo-blur.web.cjs'),
    '^expo-linear-gradient$': '<rootDir>/src/test/mocks/expo-linear-gradient.ts',
    // Must precede `^ui/(.*)$` so icons stay mocked locally.
    '^ui/src/components/icons$': '<rootDir>/src/test/mocks/ui-icons.ts',
    '^uniswap/(.*)$': '<rootDir>/../../packages/uniswap/$1',
    '^utilities/(.*)$': '<rootDir>/../../packages/utilities/$1',
    '^wallet/(.*)$': '<rootDir>/../../packages/wallet/$1',
    '^ui/(.*)$': '<rootDir>/../../packages/ui/$1',
  },
  resolver: '../../packages/wallet/jest-permit2-resolver.cjs',
  openHandlesTimeout: 2000,
  // Do not set `forceExit` here — it blocks honest `--detectOpenHandles`. Default `yarn test`
  // passes `--forceExit` in package.json; leak hunts use jest.open-handles.config.cjs.
}
