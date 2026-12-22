const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

/** @type {import('jest').Config} */
module.exports = withJestGlobals({
  // 直接跑构建产物里的测试（纯 JS CJS，使用 dist/*.test.cjs）
  testEnvironment: 'node',
  roots: ['<rootDir>/dist'],
  testMatch: ['**/*.test.cjs'],
  moduleFileExtensions: ['js', 'cjs', 'json'],
  transform: {},
})

