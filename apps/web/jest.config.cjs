/* eslint-env node */
/**
 * 让 `yarn jest` / `npx jest` 与 `craco test` 使用同一套 Jest 配置（含 `@swc/jest` 与 craco `jest.configure`）。
 * 仅配 package.json 的 `jest` 字段时，直接跑 jest 不会加载 craco，TSX 会报 “Support for jsx isn't enabled”。
 *
 * 从 monorepo 根目录跑 web 测试：`config/jest-presets/jest/web-root.config.cjs`（`yarn web:test:jest -- …`），或
 * `yarn workspace @uniswap/interface test -- …` / 先 `cd apps/web` 再 `npx jest …`。
 *
 * **不要**对 `craco test` 再传文件路径形式的 `--config`：`react-scripts/scripts/test.js` 会再追加一个内联 JSON
 * `--config`，与 CLI 冲突后 Jest 里 `argv.config` 可能非 string，`jest-cli` 的 `check()` 调用 `.match` 会崩
 *（`argv.config.match is not a function`）。需要换配置时：单独起 `jest` 进程，例如
 * `jest --config=jest.open-handles.config.cjs`，且该文件内 `require('./jest.config.cjs')` 以复用本文件的 craco 合并结果。
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test'

const path = require('path')
const { createJestConfig } = require('@craco/craco')
const cracoConfig = require('./craco.config.cjs')
const {
  stripGlobalOnlyJestKeys,
  resolveWebJestCacheDirectory,
  getMonorepoSdkJestModuleNameMapper,
} = require('../../config/jest-presets/jest/web-app-jest.cjs')
const { getTamaguiWebJestModuleNameMapper } = require('../../config/jest-presets/jest/tamagui-web-jest-moduleNameMapper.cjs')
const { getPlaywrightAppJestModuleNameMapper } = require('../../config/jest-presets/jest/playwright-app-jest-moduleNameMapper.cjs')

const base = stripGlobalOnlyJestKeys(createJestConfig(cracoConfig, { env: process.env.NODE_ENV }))

// Craco/CRA resolves `rootDir` from `process.cwd()`, not from this file. When Jest loads this
// config from the monorepo root (`jest.config.web.cjs` → `projects`), cwd is wrong unless fixed.
const rootDir = __dirname
/** Jest’s resolver does not always honor `package.json` `exports` for `msw/node`; map to the on-disk CJS entry. */
const mswNodePath = path.join(path.dirname(require.resolve('msw/package.json')), 'lib', 'node', 'index.js')
/** `@mswjs/interceptors` does not export `package.json`; derive from hoisted `node_modules` next to `msw`. */
const mswInterceptorsNodeDir = path.join(path.dirname(mswNodePath), '..', '..', '..', '@mswjs', 'interceptors', 'lib', 'node', 'interceptors')

const reactActEnvPath = require.resolve('../../config/jest-presets/jest/jest-react-act-env.cjs')
const reanimatedShimPath = require.resolve(
  '../../config/jest-presets/jest/jest-react-native-reanimated-shim.cjs',
)
const baseSetupFiles = Array.isArray(base.setupFiles) ? base.setupFiles : []

const tamaguiWebMapper = getTamaguiWebJestModuleNameMapper({
  resolveRoots: [rootDir, path.join(rootDir, '..', '..')],
})

// Durable cache: `apps/web/.jest-cache/uniswap-interface-jest-cache` (override: `JEST_CACHE_DIRECTORY`).
/** @type {number | string | undefined} */
const jestMaxWorkers =
  process.env.JEST_MAX_WORKERS !== undefined && process.env.JEST_MAX_WORKERS !== ''
    ? process.env.JEST_MAX_WORKERS
    : process.platform === 'win32'
      ? 2
      : undefined

// 原 `package.json` 的 `jest` 字段（Jest 不允许与 `jest.config.cjs` 并存，故移至此合并）
// `moduleNameMapper` 覆盖嵌套的 `packages/ui/node_modules/react-native-reanimated`（`jest.mock` 单独做不到）。
module.exports = {
  ...base,
  rootDir,
  cacheDirectory: resolveWebJestCacheDirectory(rootDir),
  ...(jestMaxWorkers !== undefined ? { maxWorkers: jestMaxWorkers } : {}),
  // CRA also derives `modulePaths` from cwd; empty when Jest is started from the monorepo root.
  modulePaths: [path.join(rootDir, 'src')],
  /** For root `jest --config config/jest-presets/jest/web-root.config.cjs --selectProjects web`. */
  displayName: 'web',
  // Gives `--detectOpenHandles` time to print useful reports (especially on slower Windows workers).
  openHandlesTimeout: 5000,
  // Do not set `forceExit` here — use `yarn test` (--forceExit on both Jest stages). Leak hunts:
  // `jest.open-handles.config.cjs` + `jest.permit2-integration.open-handles.config.cjs`.
  setupFiles: [reactActEnvPath, ...baseSetupFiles],
  moduleNameMapper: {
    ...(base.moduleNameMapper || {}),
    ...getMonorepoSdkJestModuleNameMapper(),
    // Upstream web alias: bare `uniswap/src/i18n` → index.web-app (no wallet i18n-setup).
    '^uniswap/src/i18n$': path.join(rootDir, '../../packages/uniswap/src/i18n/index.web-app.ts'),
    '^react-native-reanimated$': reanimatedShimPath,
    '^hooks/useConnect$': '<rootDir>/src/hooks/useConnect.tsx',
    '^@/hooks/useConnect$': '<rootDir>/src/hooks/useConnect.tsx',
    '^~/(.*)$': '<rootDir>/src/$1',
    '^hooks/connectionProvider$': '<rootDir>/src/hooks/connectionProvider.tsx',
    '^@/hooks/connectionProvider$': '<rootDir>/src/hooks/connectionProvider.tsx',
    '^hooks/wagmiConnectWrappers$': '<rootDir>/src/hooks/wagmiConnectWrappers.tsx',
    '^@/hooks/wagmiConnectWrappers$': '<rootDir>/src/hooks/wagmiConnectWrappers.tsx',
    '^backend-statsig-local-init$': path.join(__dirname, '..', '..', 'backend', 'src', 'routes', 'statsig.ts'),
    '^msw/node$': mswNodePath,
    '^@mswjs/interceptors/ClientRequest$': path.join(mswInterceptorsNodeDir, 'ClientRequest', 'index.js'),
    '^@mswjs/interceptors/XMLHttpRequest$': path.join(mswInterceptorsNodeDir, 'XMLHttpRequest', 'index.js'),
    '^@mswjs/interceptors/fetch$': path.join(mswInterceptorsNodeDir, 'fetch', 'index.js'),
    // Same as craco jest.configure + register-module-aliases PLAYWRIGHT_APP_SUBPATHS.
    ...getPlaywrightAppJestModuleNameMapper(),
    // Cypress fixture imports (`cypress/fixtures/...`) from Jest — anchored like Playwright subpaths.
    '^cypress/fixtures/(.*)$': '<rootDir>/cypress/fixtures/$1',
    ...tamaguiWebMapper,
  },
  collectCoverageFrom: [
    'src/**/*.ts*',
    '!src/**/*.d.ts',
    '!src/abis/types/**',
    '!src/constants/**/*.ts',
    '!src/graphql/**/__generated__/**',
    '!src/locales/**',
    '!src/test-utils/**',
    '!src/types/v3/**',
  ],
  coveragePathIgnorePatterns: ['.snap'],
}
