// this allows us to use es6, es2017, es2018 syntax (const, spread operators outside of array literals, etc.)
/* eslint-env es6, es2017, es2018 */

const path = require('path')
const preset = require('../../config/jest-presets/jest/jest-preset')
const { resolveUniswapPackageJestCacheDirectory } = require('../../config/jest-presets/jest/uniswap-jest-cache-directory.cjs')

const repoRoot = path.join(__dirname, '../..')
/** Userland `punycode` (workspace root); avoids Node built-in DEP0040 from `whatwg-url-without-unicode` → Expo winter → axios in Jest. */
const punycodeUserland = require.resolve('punycode/punycode.js', { paths: [repoRoot] })

module.exports = {
  ...preset,
  cacheDirectory: resolveUniswapPackageJestCacheDirectory(__dirname),
  testTimeout: 15000,
  preset: 'jest-expo',
  setupFilesAfterEnv: [...(preset.setupFilesAfterEnv ?? []), '<rootDir>/jest-setup-after-env.js'],
  // permit2-sdk 源码用 `./foo.js`（NodeNext）；Jest 的 moduleNameMapper 匹配不到相对 request，需与 apps/web 相同的 resolver
  resolver: path.join(__dirname, '../../apps/web/jest-permit2-resolver.cjs'),
  displayName: 'Uniswap Package',
  collectCoverageFrom: [
    'src/**/*.{js,ts,tsx}',
    '!src/**/*.stories.**',
    '!src/abis/**', // auto-generated abis
    '!**/node_modules/**',
  ],
  coverageThreshold: {
    global: {
      lines: 0,
    },
  },
  haste: {
    defaultPlatform: 'ios',
    platforms: ['ios', 'native'],
  },
  setupFiles: [...(preset.setupFiles ?? []), './jest-setup-wagmi-mock.cjs', './jest-setup.js'],
  openHandlesTimeout: 2000,
  // we map core to tamagui's test bundle, this just makes setup simpler for jest
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    '^punycode$': punycodeUserland,
    '@tamagui/core': '@tamagui/core/native-test',
    '@tamagui/web': '@tamagui/core/native-test',
    // jest-expo merges repo tsconfig `paths` with `<rootDir>` only, which breaks `packages/*` aliases (see uniswap mapper).
    '^uniswap/(.*)$': '<rootDir>/$1',
    '^utilities/(.*)$': '<rootDir>/../utilities/$1',
    '^ui/(.*)$': '<rootDir>/../ui/$1',
    '^wallet/(.*)$': '<rootDir>/../wallet/$1',
    '^@uniswap/sdk-core$': '<rootDir>/../sdk-core/src',
  },
}
