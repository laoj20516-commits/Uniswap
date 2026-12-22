'use strict'

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  setupFilesAfterEnv: [
    '<rootDir>/../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
  ],
}
