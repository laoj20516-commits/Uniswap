/* eslint-env es6, es2017, es2018, node */
/**
 * Web / jsdom Jest project for `packages/ui`: resolves `.web.tsx` implementations (e.g. `PlainImage.web`)
 * and uses `react-native-web` instead of `react-native`, matching Metro web bundling.
 *
 * Run: `yarn workspace ui run test:web` or `yarn jest --config jest.config.web.cjs`
 *
 * @see jest.config.cjs — native / jest-expo (excludes `*.web.test.*`)
 */
const path = require('path')
const preset = require('../../config/jest-presets/jest/jest-preset.js')
const { resolveUiPackageJestCacheDirectory } = require('../../config/jest-presets/jest/ui-jest-cache-directory.cjs')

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
    '@babel/plugin-proposal-export-namespace-from',
  ].filter(Boolean),
}

const rootDir = __dirname

/** @type {import('jest').Config} */
module.exports = {
  ...preset,
  rootDir,
  displayName: 'UI Package (web/jsdom)',
  cacheDirectory: path.join(resolveUiPackageJestCacheDirectory(__dirname), 'web-jest'),
  testEnvironment: 'jsdom',
  testMatch: ['<rootDir>/src/**/*.web.test.{ts,tsx}'],
  transform: {
    '^.+\\.(t|j)sx?$': [
      'babel-jest',
      {
        presets: babelConfig.presets,
        plugins: babelConfig.plugins,
      },
    ],
  },
  moduleNameMapper: {
    ...preset.moduleNameMapper,
    '^react-native$': 'react-native-web',
    // Subpaths are not mirrored 1:1 on `react-native-web`; only map the package root.
    '^react-native/(.*)$': 'react-native-web/$1',
    // Prefer web implementations (same as Metro `web` platform).
    '^ui/src/components/UniversalImage/internal/PlainImage$':
      '<rootDir>/src/components/UniversalImage/internal/PlainImage.web.tsx',
    '^ui/src/components/UniversalImage/internal/SvgImage$':
      '<rootDir>/src/components/UniversalImage/internal/SvgImage.tsx',
    '^ui/(.*)$': '<rootDir>/$1',
    '^utilities/(.*)$': '<rootDir>/../utilities/$1',
    // Use real Tamagui web entrypoints (not `native-test` from RN jest config).
    '^@tamagui/core$': '@tamagui/core',
    '^@tamagui/web$': '@tamagui/web',
  },
  setupFiles: [
    require.resolve('../../config/jest-presets/jest/jest-react-act-env.cjs'),
    './jest-setup-web.js',
    './jest-setup.js',
  ],
  setupFilesAfterEnv: [
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
    '<rootDir>/jest-fail-on-console-setup.cjs',
  ],
}
