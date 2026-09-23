const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

/** @type {import('jest').Config} */
module.exports = withJestGlobals({
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/test/**/*.test.ts'],
  moduleNameMapper: {
    // Only this package's src modules (not node_modules `./foo.js` like react-is).
    '^\\.\\/(types|isVersionUpdate|diffTokenLists|minVersionBump|nextVersion|versionComparator|getVersionUpgrade|tokenlist\\.schema\\.gen)\\.js$':
      '<rootDir>/src/$1.ts',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.test.json',
        useESM: false,
      },
    ],
  },
})
