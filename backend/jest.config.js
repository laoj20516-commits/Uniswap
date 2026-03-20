// Jest: 复用根 config/jest-presets（backend-preset），仅保留 backend 专属项
export default {
  preset: '<rootDir>/../config/jest-presets/jest/backend',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.ts', '**/*.test.ts', '**/*.integration.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      tsconfig: './tsconfig.test.json',
      useESM: true,
    }],
  },
}
