/**
 * Shared Jest preset for backend (Node + ESM) tests.
 * Used by backend/jest.config.js so backend reuses root config.
 */
const { transformIgnorePatterns } = require('./node-modules-esm-transform-allowlist.cjs')

module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  /** default-esm + experimental-vm-modules 下需注入全局，否则 jest.mock 等处报 ReferenceError: jest is not defined */
  injectGlobals: true,
  extensionsToTreatAsEsm: ['.ts'],
  testTimeout: 10000,
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/*.test.ts',
    '!src/**/*.integration.test.ts',
    '!src/**/__tests__/**',
    '!**/node_modules/**',
  ],
  setupFilesAfterEnv: [],
  moduleNameMapper: {
    // workspace 包 @laotl5342/universal-router 子路径：Jest 不解析 package exports，显式映射到源码
    '^@laotl5342/universal-router/planner$': '<rootDir>/../packages/universal-router/src/planner.ts',
    '^@laotl5342/universal-router/constants$': '<rootDir>/../packages/universal-router/src/constants.ts',
    '^\\.\\./config/env\\.js$': '<rootDir>/src/config/env.test.stub.ts',
    '^\\.\\./config/unified-cache-config\\.js$': '<rootDir>/src/config/unified-cache-config.test.stub.ts',
    '^\\.\\./client\\.js$': '<rootDir>/src/graphql/client.test.stub.ts',
    '^.+graphql/client\\.js$': '<rootDir>/src/graphql/client.test.stub.ts',
    // 仅映射后端源码里实际出现的相对路径；勿用 (\\.\\./)+，否则会劫持 workspace 包内
    // 的 `../../constants/abis.js`（与 stub 无关，需解析到各包自己的 abis，如 multicall3Abi）。
    '^\\.\\./constants/abis\\.js$': '<rootDir>/src/constants/abis.test.stub.ts',
    '^\\.\\./\\.\\./\\.\\./constants/abis\\.js$': '<rootDir>/src/constants/abis.test.stub.ts',
    '^.+utils/getTokenProject\\.js$': '<rootDir>/src/utils/getTokenProject.test.stub.ts',
    '^.+swappableTokensSameChain\\.js$': '<rootDir>/src/routes/tradingApi/services/swappableTokensSameChain.test.stub.ts',
    // 显式 CJS shim，避免 ESM 下 map 到 `lodash` 主包时丢失命名导出（cloneDeep 等）
    '^lodash-es$': '<rootDir>/../config/jest-presets/jest/backend/lodash-es-jest-shim.cjs',
    '^lodash-es/(.*)$': 'lodash/$1',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  // 白名单逻辑见同目录 node-modules-esm-transform-allowlist.cjs（.cjs 便于 ESM jest.config require）
  transformIgnorePatterns,
}
