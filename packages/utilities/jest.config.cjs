// this allows us to use es6, es2017, es2018 syntax (const, spread operators outside of array literals, etc.)
/* eslint-env es6, es2017, es2018 */

// See `config/jest-presets/jest/setup.js` — skip Node `timers` global patch so `jest.useFakeTimers()` is less entangled.
process.env.JEST_SKIP_PRESET_NODE_TIMERS_PATCH = '1'

const preset = require('../../config/jest-presets/jest/jest-preset')
const { resolveUtilitiesPackageJestCacheDirectory } = require('../../config/jest-presets/jest/utilities-jest-cache-directory.cjs')

module.exports = {
  ...preset,
  cacheDirectory: resolveUtilitiesPackageJestCacheDirectory(__dirname),
  displayName: 'Utilities Package',
  collectCoverageFrom: [
    'src/**/*.{js,ts,tsx}',
    '!src/**/*.stories.**',
    '!**/node_modules/**',
  ],
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    // NodeNext-style `./foo.js` specifiers in TS sources (see `src/time/time.ts`).
    '^\\.\\/connect-rpc-timeout-constants\\.js$': '<rootDir>/src/time/connect-rpc-timeout-constants.ts',
    // Utilities absolute alias path used by source/tests.
    '^utilities/src/time/connect-rpc-timeout-constants\\.js$': '<rootDir>/src/time/connect-rpc-timeout-constants.ts',
    '@tamagui/core': '@tamagui/core/native-test',
    '@tamagui/web': '@tamagui/core/native-test',
  },
  coverageThreshold: {
    global: {
      lines: 0,
    },
  },
  setupFiles: [...(preset.setupFiles ?? []), './jest-polyfills.cjs'],
  setupFilesAfterEnv: [
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    ...(preset.setupFilesAfterEnv ?? []),
    './jest-setup.js',
  ],
  openHandlesTimeout: 2000,
  // Do not set `forceExit` here — it hides worker teardown issues from `--detectOpenHandles`.
  // Default `yarn test` passes `--forceExit` in package.json; leak hunts use jest.open-handles.config.cjs.
}
