const path = require('path')
const preset = require('../../config/jest-presets/jest/jest-preset')
const { resolveMobileAppJestCacheDirectory } = require('../../config/jest-presets/jest/mobile-jest-cache-directory.cjs')

const reanimatedShim = path.join(__dirname, '../../config/jest-presets/jest/jest-react-native-reanimated-shim.cjs')

module.exports = {
  ...preset,
  cacheDirectory: resolveMobileAppJestCacheDirectory(__dirname),
  // Saga / migration suites and Windows transform-cache contention need headroom.
  testTimeout: 60000,
  ...(process.platform === 'win32' ? { maxWorkers: 1 } : {}),
  testEnvironmentOptions: {
    ...preset.testEnvironmentOptions,
    customExportConditions: ['react-native'],
  },
  preset: 'jest-expo',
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
  setupFiles: [
    ...(preset.setupFiles ?? []),
    '<rootDir>/jest-rntl-env.cjs',
    '../../config/jest-presets/jest/setup.js',
    './jest-setup.js',
    '../../node_modules/react-native-gesture-handler/jestSetup.js',
    '<rootDir>/jest-url-polyfill.cjs',
  ],
  setupFilesAfterEnv: [...(preset.setupFilesAfterEnv ?? []), '<rootDir>/jest-setup-after-env.js'],
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    '^react-native-device-info$': '<rootDir>/src/test/mocks/react-native-device-info.ts',
    '^react-native-gesture-handler$': '<rootDir>/src/test/mocks/react-native-gesture-handler.ts',
    '^react-native-reanimated$': reanimatedShim,
    '^expo-blur$': '<rootDir>/src/test/mocks/expo-blur.ts',
    '^expo-linear-gradient$': '<rootDir>/src/test/mocks/expo-linear-gradient.ts',
    // Must precede `^ui/(.*)$` so icons stay mocked locally.
    '^ui/src/components/icons$': '<rootDir>/src/test/mocks/ui-icons.ts',
    '^uniswap/(.*)$': '<rootDir>/../../packages/uniswap/$1',
    '^utilities/(.*)$': '<rootDir>/../../packages/utilities/$1',
    '^wallet/(.*)$': '<rootDir>/../../packages/wallet/$1',
    '^ui/(.*)$': '<rootDir>/../../packages/ui/$1',
  },
  resolver: '../../packages/wallet/jest-permit2-resolver.cjs',
}
