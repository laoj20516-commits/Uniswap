/**
 * Shared Jest preset for backend (Node + ESM) tests.
 * Used by backend/jest.config.js so backend reuses root config.
 */
module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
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
    '^(\\.\\./)+constants/abis\\.js$': '<rootDir>/src/constants/abis.test.stub.ts',
    '^.+utils/getTokenProject\\.js$': '<rootDir>/src/utils/getTokenProject.test.stub.ts',
    '^.+swappableTokensSameChain\\.js$': '<rootDir>/src/routes/tradingApi/services/swappableTokensSameChain.test.stub.ts',
    '^lodash-es$': 'lodash',
    '^lodash-es/(.*)$': 'lodash/$1',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transformIgnorePatterns: ['/node_modules/(?!lodash-es)'],
}
