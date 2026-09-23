'use strict'

const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

/** @type {import('jest').Config} */
module.exports = withJestGlobals({
  testEnvironment: 'node',
  setupFilesAfterEnv: [
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
  ],
})
