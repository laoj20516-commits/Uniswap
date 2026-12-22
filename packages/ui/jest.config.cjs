/* eslint-env es6, es2017, es2018 */

const path = require('path')
const preset = require('../../config/jest-presets/jest/jest-preset')
const {
  resolveUiPackageJestCacheDirectory,
} = require('../../config/jest-presets/jest/ui-jest-cache-directory.cjs')

// Forward-slash abs paths: Windows path.normalize turns `…/$1` into `…\$1` and breaks Jest $n.
const uiPkgRootPosix = path.resolve(__dirname).replace(/\\/g, '/')
const utilitiesPkgRootPosix = path.resolve(__dirname, '../utilities').replace(/\\/g, '/')

/**
 * Babel config for the UI package. This is inside the jest config because
 * at the time of configuration there was no babel config for the UI package.
 */
const babelConfig = {
  presets: ['module:@react-native/babel-preset', '@babel/preset-typescript'],
  plugins: [
    [
      'module:react-native-dotenv',
      {
        moduleName: 'react-native-dotenv',
        path: '../../.env.defaults',
        safe: true,
        allowUndefined: false,
      },
    ],
    // React Native Reanimated plugin fix
    '@babel/plugin-proposal-export-namespace-from',
  ].filter(Boolean),
}

module.exports = {
  ...preset,
  cacheDirectory: resolveUiPackageJestCacheDirectory(__dirname),
  preset: 'jest-expo',
  transform: {
    '^.+\\.(tsx?|jsx?|mjs|cjs)$': [
      'babel-jest',
      {
        presets: babelConfig.presets,
        plugins: babelConfig.plugins,
      },
    ],
  },
  displayName: 'UI Package',
  testPathIgnorePatterns: [
    ...(Array.isArray(preset.testPathIgnorePatterns) ? preset.testPathIgnorePatterns : []),
    '\\.web\\.test\\.[^.]+$', // run only under `jest.config.web.cjs` (jsdom + .web.tsx resolution)
  ],
  collectCoverageFrom: ['src/**/*.{js,ts,tsx}', '!src/**/*.stories.**', '!**/node_modules/**'],
  coverageThreshold: {
    global: {
      lines: 0,
    },
  },
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    '@tamagui/core': '@tamagui/core/native-test',
    '@tamagui/web': '@tamagui/core/native-test',
    // Override shared preset's PlainImage→.web (for uniswap/wallet RN+jsdom hybrids).
    // This suite is jest-expo / native: production Metro resolves PlainImage.native.tsx → RN Image.
    '^ui/src/components/UniversalImage/internal/PlainImage$': `${uiPkgRootPosix}/src/components/UniversalImage/internal/PlainImage.native.tsx`,
    '^ui/src/components/touchable/TouchableArea/TouchableAreaFrame$': `${uiPkgRootPosix}/src/components/touchable/TouchableArea/TouchableAreaFrame.native.tsx`,
    '^ui/src/theme/animations$': `${uiPkgRootPosix}/src/theme/animations/index.native.ts`,
    '^ui/src/theme/animations/index$': `${uiPkgRootPosix}/src/theme/animations/index.native.ts`,
    // `package.json` has `"type": "module"`; jest-expo maps monorepo tsconfig paths with `<rootDir>` and breaks `packages/*` aliases.
    '^ui/(.*)$': `${uiPkgRootPosix}/$1`,
    '^utilities/(.*)$': `${utilitiesPkgRootPosix}/$1`,
  },
  setupFiles: [
    ...(preset.setupFiles ?? []),
    './jest-setup-native-tamagui.cjs',
    './jest-setup.js',
    '../../node_modules/react-native-gesture-handler/jestSetup.js',
  ],
  setupFilesAfterEnv: [
    ...(preset.setupFilesAfterEnv ?? []),
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    '<rootDir>/jest-fail-on-console-setup.cjs',
  ],
}
