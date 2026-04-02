const preset = require('../../config/jest-presets/jest/jest-preset')

module.exports = {
  ...preset,
  testTimeout: 15000,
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
    '../../config/jest-presets/jest/setup.js',
    './jest-setup.js',
    '../../node_modules/react-native-gesture-handler/jestSetup.js',
  ],
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    '^react-native-device-info$': '<rootDir>/src/test/mocks/react-native-device-info.ts',
    '^react-native-gesture-handler$': '<rootDir>/src/test/mocks/react-native-gesture-handler.ts',
    '^react-native-reanimated$': '<rootDir>/src/test/mocks/react-native-reanimated.ts',
    '^expo-blur$': '<rootDir>/src/test/mocks/expo-blur.ts',
    '^ui/src/components/icons$': '<rootDir>/src/test/mocks/ui-icons.ts',
  },
  resolver: '../../packages/wallet/jest-permit2-resolver.cjs',
}
