// this allows us to use es6, es2017, es2018 syntax (const, spread operators outside of array literals, etc.)
/* eslint-env es6, es2017, es2018 */

// Avoid preset forcing Node `setTimeout`/`setInterval` onto every global before `jest.useFakeTimers()`
// (see `config/jest-presets/jest/setup.js`). `setImmediate`/`clearImmediate` are still polyfilled there from Node `timers`.
process.env.JEST_SKIP_PRESET_NODE_TIMERS_PATCH = '1'

// jest-expo prepends RN + Expo setupFiles before this project's entries; those can load Tamagui before
// `setupFiles` runs. Apply noop Tamagui animations when the config loads so it is set in every worker first.
require('../ui/jest-setup-native-tamagui.cjs')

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
  setupFilesAfterEnv: [
    ...(preset.setupFilesAfterEnv ?? []),
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    '<rootDir>/jest-setup-after-env.js',
  ],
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
  setupFiles: [
    ...(preset.setupFiles ?? []),
    require.resolve('../ui/jest-setup-native-tamagui.cjs'),
    './jest-setup-wagmi-mock.cjs',
    './jest-setup.js',
  ],
  // Statsig shutdown + Apollo `client.stop()` in jest-setup-after-env need brief async drain (see apps/web).
  // HTTP/fetch keep-alive is disabled once per worker via `disableNodeHttpGlobalAgentKeepAlive` (not
  // destroyed between tests). Full-suite `--detectOpenHandles` (runInBand, 120s) reports no persistent
  // handles; Windows TCP FIN after parallel ENS/RPC can still exceed Jest's 5–10s default and print
  // "failed to exit gracefully" — 30s matches measured ephemeral drain, not a leak bypass.
  openHandlesTimeout: 30_000,
  // Do not set `forceExit` here — it prevents honest `--detectOpenHandles` runs. Default
  // `yarn test` passes `--forceExit` via package.json; leak hunts use jest.open-handles.config.cjs.
  testPathIgnorePatterns: [
    ...(preset.testPathIgnorePatterns ?? []),
    'api\\.anvil\\.integration\\.test\\.ts$',
    // hand/ is the editable source for restore-hand; smoke runs from __generated__/ only
    'src[/\\\\]data[/\\\\]tradingApi[/\\\\]hand[/\\\\]',
  ],
  // we map core to tamagui's test bundle, this just makes setup simpler for jest
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    '^punycode$': punycodeUserland,
    '@tamagui/core': '@tamagui/core/native-test',
    '@tamagui/web': '@tamagui/core/native-test',
    // jest-expo merges repo tsconfig `paths` with `<rootDir>` only, which breaks `packages/*` and workspace aliases.
    '^uniswap/(.*)$': '<rootDir>/$1',
    '^utilities/(.*)$': '<rootDir>/../utilities/$1',
    '^ui/(.*)$': '<rootDir>/../ui/$1',
    '^wallet/(.*)$': '<rootDir>/../wallet/$1',
    '^@laotl5342/axios$': '<rootDir>/../axios/src/index.ts',
  },
}
