// Jest（backend）：preset 见 config/jest-presets/jest/backend；本文件为 ESM（import/export）。
//
// —— 生产 vs 测试（刻意双轨，行业标准）——
// • 生产：`backend/package.json` 的 `"type": "module"` + `tsconfig.json` → `config/tsconfig/backend.json` 的 **NodeNext**，
//   Node 直接跑 ESM（`tsc` 产出或 `tsx`），与「最高标准」一致。
// • 测试：Jest 29 的 `jest.mock` / 提升语义建立在 **CommonJS 式** 的 require 拦截上；ts-jest 因此用 **`useESM: false`**
//   + `tsconfig.jest.json` 里的 **module: CommonJS / moduleResolution: Node10**，对源码做**第二次编译**再交给 Jest。
//   这不是「测试不是 ESM」，而是**执行层**为 mock 可靠性选的兼容模式；**类型与生产**仍以 `tsconfig.json` / `tsconfig.test.json` 为准。
// • 被 ts-jest 拉进测试图的源码，在 CJS 编译选项下不能用 `import.meta`、不能用 `import … with { type: 'json' }`（TS 会报 TS1343/TS2823）。
//   与生产行为对齐的写法：统一用 `src/utils/runtimePaths.ts`（getBackendSrcDir / getPackagesDir 等）+ `readFileSync` / `path.join`，
//   与仓库内其它后端脚本一致，且不依赖 `import.meta.url`。
//
// TypeScript 分层（勿与 config/tsconfig/tests.json 混用）：
// - `tsc --noEmit -p ./tsconfig.test.json` 与生产同图。
// - ts-jest 专用 `tsconfig.jest.json`（paths + rootDir + CJS 覆盖）。
//
// 运行：`node scripts/run-jest.mjs`（无需 --experimental-vm-modules）。
// 需要原生 ESM 跑 Jest 的包见 `packages/uniswap/scripts/jest-with-experimental-vm-modules.cjs`（与 backend 策略不同）。

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import process from 'node:process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { protobufNodeModulesTransform } = require('../config/jest-presets/jest/backend/node-modules-esm-transform-allowlist.cjs')
const { resolveBackendJestCacheDirectory } = require('../config/jest-presets/jest/backend-jest-cache-directory.cjs')

const winLocalMaxWorkers =
  process.platform === 'win32' && process.env.CI !== 'true' && process.env.JEST_MAX_WORKERS == null ? '50%' : undefined

export default {
  preset: '<rootDir>/../config/jest-presets/jest/backend',
  globalTeardown: '<rootDir>/jest-global-teardown.cjs',
  /** Before any test module: force NODE_ENV=test + broken-pipe guards (see jest-setup-env.cjs). */
  setupFiles: ['<rootDir>/jest-setup-env.cjs'],
  setupFilesAfterEnv: ['<rootDir>/jest-setup-after-env.cjs'],
  roots: ['<rootDir>/src'],
  /** Durable: `<backend>/.jest-cache` via `jest-cache-directory.cjs` (override: `JEST_CACHE_DIRECTORY`) */
  cacheDirectory: resolveBackendJestCacheDirectory(__dirname),
  /** 与 packages/utilities、wallet 一致：短等待；泄漏排查用 jest.open-handles.config.mjs（120s） */
  openHandlesTimeout: 2000,
  /**
   * CI / 显式 JEST_FORCE_EXIT=1 时强制退出，避免句柄残留导致 worker 挂死。
   * 勿在 `test:open-handles*` 中依赖 forceExit（见 jest.open-handles.config.mjs）。
   * 默认 `yarn test`（run-backend-tests.mjs）本地不传 forceExit；CI / JEST_FORCE_EXIT=1 时启用。
   */
  forceExit: process.env.CI === 'true' || process.env.JEST_FORCE_EXIT === '1',
  ...(winLocalMaxWorkers != null ? { maxWorkers: winLocalMaxWorkers } : {}),
  testMatch: ['**/__tests__/**/*.ts', '**/*.test.ts', '**/*.integration.test.ts'],
  transform: {
    '.+@apollo[\\\\/]client.+\\.js$': [
      'babel-jest',
      {
        presets: [['@babel/preset-env', { targets: { node: 'current' }, modules: 'commonjs' }]],
      },
    ],
    '.+@uniswap[\\\\/]client-explore[\\\\/].+\\.js$': protobufNodeModulesTransform,
    '.+@uniswap[\\\\/]client-search[\\\\/].+\\.js$': protobufNodeModulesTransform,
    '.+@uniswap[\\\\/]client-pools[\\\\/].+\\.js$': protobufNodeModulesTransform,
    '.+@uniswap[\\\\/]client-embeddedwallet[\\\\/].+\\.js$': protobufNodeModulesTransform,
    '.+@uniswap[\\\\/]v4-sdk[/\\\\].+\\.js$': protobufNodeModulesTransform,
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: './tsconfig.jest.json',
        useESM: false,
        /** 逐文件 transpile、不建全量 Program，显著缩短首跑与大数据图用例的 Jest 开销 */
        isolatedModules: true,
        /** 不在 Jest 内做语义诊断；类型以 `yarn typecheck` / CI tsc 为准 */
        diagnostics: false,
      },
    ],
  },
}
