/* eslint-env node */
/**
 * 仅跑 `*.permit2-integration.test.*`：真实 `usePermitAfterConnect`（无默认 setup 里的 stub）。
 * 用法：`yarn test:permit2-integration`，或主流程 `yarn test`（craco 后串联本 config）。
 *
 * 主 `craco test` 已 `testPathIgnorePatterns` 排除此类文件，避免与 `setupTests.ts` 的 mock 冲突。
 */
const base = require('./jest.config.cjs')

module.exports = {
  ...base,
  // 覆盖 craco/base 里为「主 test」加的 `permit2-integration` 排除，否则本 config 会 0 tests
  testPathIgnorePatterns: ['e2e'],
  setupFilesAfterEnv: ['<rootDir>/src/setupTests.permit2-integration.ts'],
  testMatch: [
    '<rootDir>/src/**/*.permit2-integration.test.ts',
    '<rootDir>/src/**/*.permit2-integration.test.tsx',
  ],
}
