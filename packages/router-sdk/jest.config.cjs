/** @type {import('jest').Config} */
module.exports = {
  // 直接跑构建产物里的测试（纯 JS CJS，使用 dist/*.test.cjs）
  testEnvironment: 'node',
  roots: ['<rootDir>/dist'],
  testMatch: ['**/*.test.cjs'],
  moduleFileExtensions: ['js', 'cjs', 'json'],
  transform: {},
}

