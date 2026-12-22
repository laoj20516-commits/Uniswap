// ESM/require 兼容：使用 .cjs 扩展名强制以 CommonJS 加载，避免在 ESM 环境下出现 "require is not defined"
// this allows us to use es6, es2017, es2018 syntax (const, spread operators outside of array literals, etc.)
/* eslint-env es6, es2017, es2018 */

// jest-expo prepends RN + Expo setupFiles before this project's entries; those can load Tamagui before
// `setupFiles` runs. Apply slider/act env when the config loads so it is set in every worker first.
require('../../config/jest-presets/jest/jest-react-act-env.cjs')

const preset = require('../../config/jest-presets/jest/jest-preset')
const { resolveWalletPackageJestCacheDirectory } = require('../../config/jest-presets/jest/wallet-jest-cache-directory.cjs')

module.exports = {
  ...preset,
  cacheDirectory: resolveWalletPackageJestCacheDirectory(__dirname),
  preset: 'jest-expo',
  displayName: 'Wallet Package',
  // Opt-in perf tests (`*.perf.test.ts`): `yarn test:keyring:profile` sets `WALLET_INCLUDE_PERF_TESTS=1`.
  testPathIgnorePatterns:
    process.env.WALLET_INCLUDE_PERF_TESTS === '1' ? [] : ['\\.perf\\.test\\.tsx?$'],
  testTimeout: 15000,
  openHandlesTimeout: 2000,
  // Stale CI / hung workers: `JEST_FORCE_EXIT=1 yarn test` or `yarn test:coverage:ci` (--forceExit).
  // Do not rely on forceExit for `test:open-handles*` — use jest.open-handles.config.cjs instead.
  forceExit: process.env.CI === 'true' || process.env.JEST_FORCE_EXIT === '1',
  // Windows: parallel workers can race on Jest's transform cache (EPERM rename) when many suites import viem/chains.
  ...(process.platform === 'win32' ? { maxWorkers: 1 } : {}),
  collectCoverageFrom: [
    'src/**/*.{js,ts,tsx}',
    '!src/**/*.stories.**',
    '!src/abis/**', // auto-generated abis
    '!src/data/__generated__/**', // auto-generated graphql
    '!**/node_modules/**',
  ],
  coverageThreshold: {
    global: {
      lines: 0,
    },
  },
  haste: {
    defaultPlatform: 'ios',
    // avoid native because wallet tests assume no .native.ts
    platforms: ['web', 'ios', 'android'],
  },
  setupFiles: [
    ...(preset.setupFiles ?? []),
    require.resolve('react-native-gesture-handler/jestSetup'),
    './jest-setup.js',
  ],
  setupFilesAfterEnv: [
    ...(preset.setupFilesAfterEnv ?? []),
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    '<rootDir>/jest-setup-after-env.js',
  ],
  // we map core to tamagui's test bundle, this just makes setup simpler for jest
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    '@tamagui/core': '@tamagui/core/native-test',
    '@tamagui/web': '@tamagui/core/native-test',
    // `^ui/(.*)$` resolves `Skeleton` → `Skeleton.tsx` (PlatformSplitStubError). Prefer test mock (see Skeleton.native.mock.tsx).
    '^ui/src/loading/Skeleton$': '<rootDir>/../ui/src/loading/Skeleton.native.mock.tsx',
    // jest-expo merges repo tsconfig paths with <rootDir> only; map workspace packages like uniswap/jest.config.js
    '^uniswap/(.*)$': '<rootDir>/../uniswap/$1',
    '^utilities/(.*)$': '<rootDir>/../utilities/$1',
    '^ui/(.*)$': '<rootDir>/../ui/$1',
    '^wallet/(.*)$': '<rootDir>/$1',
    '^@uniswap/sdk-core$': '<rootDir>/../sdk-core/src',
  },
  // permit2-sdk + packages/utilities use NodeNext-style `./foo.js` in TS; moduleNameMapper cannot match relative requests.
  resolver: require.resolve('./jest-permit2-resolver.cjs'),
}
