// this allows us to use es6, es2017, es2018 syntax (const, spread operators outside of array literals, etc.)
/* eslint-env es6, es2017, es2018 */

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
    '../../config/jest-presets/jest/setup.js',
    './jest-setup.js',
  ],
}
