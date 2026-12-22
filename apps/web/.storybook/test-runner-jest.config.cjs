'use strict'

const path = require('path')
const { getJestConfig } = require('@storybook/test-runner')

const testRunnerConfig = getJestConfig()
// `getJestConfig().rootDir` 常为 monorepo 根，勿用 `<rootDir>/../../config/...`（会指到仓库外）。
const registerWebSnapshotSerializers = path.join(
  __dirname,
  '..',
  '..',
  '..',
  'config',
  'jest-presets',
  'jest',
  'registerWebSnapshotSerializers.cjs',
)

/** @type {import('jest').Config} */
module.exports = {
  ...testRunnerConfig,
  setupFilesAfterEnv: [
    registerWebSnapshotSerializers,
    ...(testRunnerConfig.setupFilesAfterEnv ?? []),
  ],
}
