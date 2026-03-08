// Jest configuration for server tests (ESM format)
export default {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.ts', '**/*.test.ts', '**/*.integration.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      // 使用专门的测试 tsconfig 文件
      tsconfig: './tsconfig.test.json',
      useESM: true,
    }],
  },
  moduleNameMapper: {
    // 在测试环境中，将对 '../config/env.js' 的导入重定向到一个简单的 stub，避免执行包含 import.meta 的真实 env.ts
    '^\\.\\./config/env\\.js$': '<rootDir>/src/config/env.test.stub.ts',
    // 将 unified-cache-config 重定向到测试 stub，避免执行 import.meta 及复杂配置逻辑
    '^\\.\\./config/unified-cache-config\\.js$': '<rootDir>/src/config/unified-cache-config.test.stub.ts',
    // 将 '../client.js'（从 graphql 子目录引用）重定向到测试 stub，避免加载 Apollo ESM 依赖和真实网络配置
    '^\\.\\./client\\.js$': '<rootDir>/src/graphql/client.test.stub.ts',
    // 防御性：凡是指向 'graphql/client.js' 的相对导入，一律重定向到测试 stub
    '^.+graphql/client\\.js$': '<rootDir>/src/graphql/client.test.stub.ts',
    // 将 '../graphql/services/localDataService.js' 重定向到测试 stub，避免 import.meta 与大 JSON 文件 IO
    '^\\.\\./graphql/services/localDataService\\.js$': '<rootDir>/src/graphql/services/localDataService.test.stub.ts',
    // 其他相对路径的 `.js` 导入，去掉扩展名以兼容 TypeScript 源文件
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  extensionsToTreatAsEsm: ['.ts'],
  testTimeout: 10000,
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/*.test.ts',
    '!src/**/*.integration.test.ts',
    '!src/**/__tests__/**',
    '!**/node_modules/**',
  ],
  setupFilesAfterEnv: [],
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
}

