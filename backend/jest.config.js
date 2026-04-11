// Jest（backend）：preset 见 config/jest-presets/jest/backend；本文件为 ESM（import/export）。
//
// TypeScript 分层（勿与 config/tsconfig/tests.json 混用）：
// - 本包测试编译用 ./tsconfig.test.json → extends config/tsconfig/backend.json（module/moduleResolution: NodeNext）。
// - config/tsconfig/tests.json 面向 apps/*、packages/* 等 Jest（module: commonjs）；backend 不用它。
// - ts-jest 下面对 compilerOptions 再合并 NodeNext，避免编译 workspace 依赖时被当成旧 module 触发 TS2823 等。
//
// ESM / Connect 客户端：`node-modules-esm-transform-allowlist.cjs` 仅放行 `@uniswap/client-*`（+ lodash-es）；
// `@bufbuild/protobuf` 不转译，避免 vm-modules 下命名导出丢失。见同目录注释。
//
// 运行：CLI 用 `node scripts/run-jest.mjs`（写死 --experimental-vm-modules，见 backend/package.json scripts）。
// Cursor/VS Code：根目录 `.vscode/settings.json` → `jest.virtualFolders` 中 name 为 `backend` 的项（`jestCommandLine`: `yarn test:jest`）与此一致。
// 仓库根目录（推荐）：统一走 Turbo，与工作区其它包一致：
//   yarn g:test:backend              → turbo run test --filter=backend（全量含 redis 段）
//   yarn g:test:backend:jest -- src/graphql/services/poolService.test.ts --runInBand
// 仅在 backend 目录：yarn test -- <path> 或 yarn test:jest <path>

import { createRequire } from 'node:module'
import process from 'node:process'

const require = createRequire(import.meta.url)
const { protobufNodeModulesTransform } = require('../config/jest-presets/jest/backend/node-modules-esm-transform-allowlist.cjs')

// Windows + Cursor/PowerShell: many parallel workers updating the default status line can trigger
// "Error: write UNKNOWN" on stderr (Jest DefaultReporter). CI keeps default parallelism.
const winLocalMaxWorkers =
  process.platform === 'win32' && process.env.CI !== 'true' && process.env.JEST_MAX_WORKERS == null ? '50%' : undefined

export default {
  preset: '<rootDir>/../config/jest-presets/jest/backend',
  globalTeardown: '<rootDir>/jest-global-teardown.mjs',
  roots: ['<rootDir>/src'],
  ...(winLocalMaxWorkers != null ? { maxWorkers: winLocalMaxWorkers } : {}),
  testMatch: ['**/__tests__/**/*.ts', '**/*.test.ts', '**/*.integration.test.ts'],
  transform: {
    // 宽松匹配：hoist / Windows 路径；命中则走 Babel loose CJS（见 preset 内 .cjs）
    '.+@uniswap[\\\\/]client-explore[\\\\/].+\\.js$': protobufNodeModulesTransform,
    '.+@uniswap[\\\\/]client-search[\\\\/].+\\.js$': protobufNodeModulesTransform,
    '.+@uniswap[\\\\/]client-pools[\\\\/].+\\.js$': protobufNodeModulesTransform,
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: './tsconfig.test.json',
        useESM: true,
        // 与 config/tsconfig/backend.json 一致；避免 Jest 编译 workspace 依赖时落到 CommonJS/旧 module，触发 TS2823 等
        compilerOptions: {
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
        },
      },
    ],
  },
}
