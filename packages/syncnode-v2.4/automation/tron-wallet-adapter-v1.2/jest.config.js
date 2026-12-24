const { withJestGlobals } = require('../../../../config/jest-presets/jest/with-jest-globals.cjs')

module.exports = withJestGlobals({
  roots: ['<rootDir>/src'],
  verbose: false,
  preset: 'ts-jest',
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/src/tests/tsconfig.json',
      },
    ],
  },
})
