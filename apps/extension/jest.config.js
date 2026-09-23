const path = require('path')
const presetShared = require('../../config/jest-presets/jest/jest-preset-shared')
const { resolveExtensionAppJestCacheDirectory } = require('../../config/jest-presets/jest/extension-jest-cache-directory.cjs')

/** `packages/utilities/src/time/time.ts` uses NodeNext `./connect-rpc-timeout-constants.js`; Jest must map to the `.ts` source (see `packages/utilities/jest.config.cjs`). */
const connectRpcTimeoutConstantsTs = path.join(
  __dirname,
  '../../packages/utilities/src/time/connect-rpc-timeout-constants.ts',
)

const fileExtensions = [
  'eot',
  'gif',
  'jpeg',
  'jpg',
  'otf',
  'png',
  'ttf',
  'woff',
  'woff2',
  'mp4',
]

module.exports = {
  ...presetShared,
  cacheDirectory: resolveExtensionAppJestCacheDirectory(__dirname),
  preset: 'jest-expo',
  // Same idea as `apps/mobile`: use `jest-preset-shared` so `jest-expo` is not overridden by a stray
  // `testEnvironment` from the default preset merge — then set jsdom explicitly (RN mapped to web).
  // jsdom + real `crypto.subtle` (Chrome parity for Scantastic RSA-OAEP / Keyring AES-GCM), with binary
  // intrinsics kept in one realm; see the environment file for why plain 'jsdom' cannot run WebCrypto.
  testEnvironment: require.resolve('../../config/jest-presets/jest/jsdom-webcrypto-environment.cjs'),
  transform: {
    '^.+\\.(t|j)sx?$': [
      'babel-jest',
      {
        configFile: './src/test/babel.config.js',
      }
    ],
  },
  moduleNameMapper: {
    ...presetShared.moduleNameMapper,
    // `wallet` and `extension` must share one `react-redux` instance or hooks see no <Provider>.
    '^react-redux$': require.resolve('react-redux'),
    '^react-native$': 'react-native-web',
    // jest-expo / <rootDir> = apps/extension — map monorepo imports used by jest-setup.js and packages/*
    '^uniswap/(.*)$': '<rootDir>/../../packages/uniswap/$1',
    '^utilities/(.*)$': '<rootDir>/../../packages/utilities/$1',
    '^ui/(.*)$': '<rootDir>/../../packages/ui/$1',
    '^wallet/(.*)$': '<rootDir>/../../packages/wallet/$1',
    '^\\.\\/connect-rpc-timeout-constants\\.js$': connectRpcTimeoutConstantsTs,
    'connect-rpc-timeout-constants\\.js$': connectRpcTimeoutConstantsTs,
  },
  moduleFileExtensions: [
    'web.js',
    'web.jsx',
    'web.ts',
    'web.tsx',
    ...fileExtensions,
    ...presetShared.moduleFileExtensions,
  ],
  resolver: "<rootDir>/src/test/jest-resolver.js",
  displayName: 'Extension Wallet',
  collectCoverageFrom: [
    'src/app/**/*.{js,ts,tsx}',
    'src/background/**/*.{js,ts,tsx}',
    'src/contentScript/**/*.{js,ts,tsx}',
    '!src/**/*.stories.**',
    '!**/node_modules/**',
  ],
  coverageThreshold: {
    global: {
      lines: 0,
    },
  },
  setupFiles: [
    ...(presetShared.setupFiles ?? []),
    './jest-setup.js',
    '../../node_modules/react-native-gesture-handler/jestSetup.js',
  ],
  setupFilesAfterEnv: [
    ...(presetShared.setupFilesAfterEnv ?? []),
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    '<rootDir>/jest-setup-after-env.js',
  ],
  openHandlesTimeout: 2000,
  // Do not set `forceExit` here — it blocks honest `--detectOpenHandles`. Default `yarn test`
  // passes `--forceExit` in package.json; leak hunts use jest.open-handles.config.cjs.
}
