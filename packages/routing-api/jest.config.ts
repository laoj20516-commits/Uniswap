/**
 * Jest config: 复用 monorepo config preset，与 backend 一致；仅覆盖 roots / collectCoverageFrom。
 */
import type { Config } from 'jest'

const config: Config = {
  preset: '<rootDir>/../../config/jest-presets/jest/backend',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.test.ts'],
  collectCoverageFrom: [
    'lib/**/*.ts',
    '!lib/**/*.d.ts',
    '!lib/**/*.test.ts',
    '!**/node_modules/**',
  ],
  // 保留原有 @swc/jest 以加速（preset 为 ts-jest，此处覆盖）
  transform: {
    '^.+\\.(t|j)s?$': '@swc/jest',
  },
}

export default config
