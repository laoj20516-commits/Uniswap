const { withJestGlobals } = require('../../config/jest-presets/jest/with-jest-globals.cjs')

/** @type {import('jest').Config} */
module.exports = withJestGlobals({
  testEnvironment: 'node',
  testEnvironmentOptions: {
    url: 'http://localhost/',
  },
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: false,
        tsconfig: 'tsconfig.json',
      },
    ],
  },
  moduleNameMapper: {},
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // 排查 worker 无法优雅退出：打印未关闭的句柄（定时器、连接等）
  detectOpenHandles: true,
  // 检测到未关闭句柄时等待 1s 再打印并退出，避免立刻 forceExit 看不到报告
  openHandlesTimeout: 1000,
  // 由 turbo/CI 通过 env 控制：CI 或 JEST_FORCE_EXIT=1 时强制退出，避免 worker 未关句柄导致卡住
  forceExit: process.env.CI === 'true' || process.env.JEST_FORCE_EXIT === '1',
})
