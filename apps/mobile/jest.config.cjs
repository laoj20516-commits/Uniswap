/* eslint-env node */
const path = require('path')
const presetShared = require('../../config/jest-presets/jest/jest-preset-shared')
const {
  resolveMobileAppJestCacheDirectory,
} = require('../../config/jest-presets/jest/mobile-jest-cache-directory.cjs')

module.exports = {
  ...presetShared,
  // `jest.config.node.cjs` runs `*.node.test.*` under `testEnvironment: 'node'` (redux-saga-friendly).
  testPathIgnorePatterns: [...(presetShared.testPathIgnorePatterns ?? []), '\\.node\\.test\\.'],
  cacheDirectory: resolveMobileAppJestCacheDirectory(__dirname),
  // Saga / migration suites and Windows transform-cache contention need headroom.
  testTimeout: 60000,
  fakeTimers: {
    // React's `act` flushes pending work through `setImmediate`, so faking it deadlocks
    // `await act(...)` in suites that call `jest.useFakeTimers()` (e.g. `SortButton`).
    doNotFake: ['setImmediate'],
  },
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
    '<rootDir>/jest-rn-device-info-native-modules.cjs',
    ...(presetShared.setupFiles ?? []),
    '<rootDir>/jest-rntl-env.cjs',
    './jest-setup.js',
    '../../node_modules/react-native-gesture-handler/jestSetup.js',
    '<rootDir>/jest-url-polyfill.cjs',
  ],
  setupFilesAfterEnv: [
    ...(presetShared.setupFilesAfterEnv ?? []),
    // MOB-2826: 与 web / extension 共用，稳定含 `TouchableArea`（`is_TouchableArea`）的 DOM 快照
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    '<rootDir>/jest-require-actual-react-native-device-info.cjs',
    '<rootDir>/jest-setup-after-env.js',
  ],
  moduleNameMapper: {
    ...presetShared.moduleNameMapper,
    // Yarn nests `react-redux` under `apps/mobile/node_modules` while `wallet` resolves the hoisted
    // copy — two instances break `Provider` vs `useDispatch` (missing context). Force one graph.
    '^react-redux$': path.join(__dirname, '../../node_modules/react-redux'),
    // `setUpXHR`'s only `URL` source, requested relatively — see the mock for why the module is replaced
    // instead of racing RN's `polyfillGlobal` from a setup file.
    '^\\.\\./Blob/URL$': '<rootDir>/src/test/mocks/react-native-blob-url.cjs',
    // Dedupe Statsig React context (nested `node_modules` can load two copies → Provider noop / useGateValue warns).
    '^@statsig/react-bindings$': path.join(__dirname, '../../node_modules/@statsig/react-bindings'),
    // Before `^utilities/(.*)$` — stable platform flags without touching RN `Platform` at import time.
    '^utilities/src/platform$': '<rootDir>/src/test/mocks/utilities-platform.ts',
    // No local stub: `react-native-gesture-handler/jestSetup.js` (in `setupFiles`) mocks the native
    // module, so the real JS builders (`Gesture.Tap().withTestId(…)`, `GestureDetector`) stay intact.
    '^expo-blur$': path.join(__dirname, '../../config/build-mocks/expo-blur.web.cjs'),
    '^expo-linear-gradient$': '<rootDir>/src/test/mocks/expo-linear-gradient.ts',
    // Must precede `^ui/(.*)$` so the barrel resolves lazily per icon instead of loading all of them.
    '^ui/src/components/icons$': '<rootDir>/src/test/mocks/ui-icons.cjs',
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
