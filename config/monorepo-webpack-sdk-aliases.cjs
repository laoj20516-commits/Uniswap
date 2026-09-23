/**
 * Single source of truth for monorepo forked-SDK webpack `resolve.alias` entries
 * and matching Jest `moduleNameMapper`（{@link getMonorepoSdkJestModuleNameMapper}）。
 *
 * Consumed by `apps/web/craco.config.cjs`、`apps/extension/webpack.config.js`；
 * Jest 侧经 `config/jest-presets/jest/web-app-jest.cjs` 转发。TS `paths` 与
 * `config/tsconfig/workspace-packages.json`（及 `apps/web` 等 tsconfig 覆盖）保持同名同路径策略。
 *
 * `REPO_PACKAGES_DIR` is always `<repo-root>/packages` (resolved from this file under `config/`).
 */
'use strict'

const path = require('path')

/** Absolute path to the monorepo `packages/` directory. */
const REPO_PACKAGES_DIR = path.resolve(__dirname, '../packages')

/**
 * @param {string} [packagesDir=REPO_PACKAGES_DIR]
 * @returns {Record<string, string>}
 */
function getMonorepoSdkWebpackAliases(packagesDir = REPO_PACKAGES_DIR) {
  const p = packagesDir
  return {
    '@uniswap/sdk-core': path.join(p, 'sdk-core/src/index.ts'),
    '@laotl5342/sdk-core': path.join(p, 'sdk-core/src/index.ts'),
    '@uniswap/v2-sdk': path.join(p, 'v2-sdk/src/index.ts'),
    '@laotl5342/v2-sdk': path.join(p, 'v2-sdk/src/index.ts'),
    '@uniswap/v3-sdk': path.join(p, 'v3-sdk/src/index.ts'),
    '@laotl5342/v3-sdk': path.join(p, 'v3-sdk/src/index.ts'),
    // Official @uniswap/permit2-sdk layout: dist/esm|cjs|types/src (Uniswap/sdks).
    '@uniswap/permit2-sdk': path.join(p, 'permit2-sdk/dist/esm/src/index.js'),
    '@laotl5342/permit2-sdk': path.join(p, 'permit2-sdk/dist/esm/src/index.js'),
    '@uniswap/router-sdk': path.join(p, 'router-sdk/src/index.ts'),
    '@laotl5342/router-sdk': path.join(p, 'router-sdk/src/index.ts'),
    '@uniswap/uniswapx-sdk': path.join(p, 'uniswapx-sdk/src/index.ts'),
    '@laotl5342/uniswapx-sdk': path.join(p, 'uniswapx-sdk/src/index.ts'),
    '@uniswap/token-lists': path.join(p, 'token-lists/src/index.ts'),
    '@laotl5342/token-lists': path.join(p, 'token-lists/src/index.ts'),
    '@laotl5342/token-list-bridge-utils': path.join(p, 'token-list-bridge-utils/src/index.ts'),
    // Prefer workspace TS sources over tsup dist: commandParser.mjs historically
    // nest-bundled @uniswap/universal-router-sdk with ethers left as __require(),
    // which throws in browser ESM ("Dynamic require of ethers is not supported").
    // Align with Jest/tsconfig paths (config/jest-presets + workspace-packages.json).
    // Use `$` on the package root so `/commandParser` is not appended onto constants.ts.
    '@laotl5342/universal-router$': path.join(p, 'universal-router/src/constants.ts'),
    '@laotl5342/universal-router/constants$': path.join(p, 'universal-router/src/constants.ts'),
    '@laotl5342/universal-router/commandParser$': path.join(
      p,
      'universal-router/src/commandParser.ts',
    ),
    '@laotl5342/universal-router/planner$': path.join(p, 'universal-router/src/planner.ts'),
    '@laotl5342/universal-router/contractEncoding$': path.join(
      p,
      'universal-router/src/contractEncoding.ts',
    ),
    '@laotl5342/axios': path.join(p, 'axios/src/index.browser.ts'),
    /**
     * 裸 `axios`：与 craco / extension webpack 及 Jest `^axios$` 一致（内部 axios-vendor，避免与 `@laotl5342/axios` 自引用）。
     */
    axios: path.join(p, 'axios/src/index.browser.ts'),
    /**
     * 与 `config/tsconfig/workspace-packages.json`、`apps/web` / `functions` tsconfig 中同名 path 一致。
     * 使用 `lib` 源码以便未构建 `dist` 时 webpack / Jest 仍可解析（`@swc/jest` 会编译该 `.ts`）。
     */
    'routing-api-hooks-allowlist': path.join(p, 'routing-api/lib/util/hooksAddressesAllowlist.ts'),
  }
}

/**
 * Jest `moduleNameMapper`：对「裸 specifier」用 `^…$` 锚定，避免误匹配 `node_modules` 内子串。
 * 路径与 {@link getMonorepoSdkWebpackAliases} 保持一致；供 `apps/web/craco.config.cjs`、`jest.config.cjs` 及
 * `config/jest-presets/jest/web-app-jest.cjs` 转发使用。
 *
 * @param {string} [packagesDir=REPO_PACKAGES_DIR]
 * @returns {Record<string, string>}
 */
function getMonorepoSdkJestModuleNameMapper(packagesDir = REPO_PACKAGES_DIR) {
  const aliases = getMonorepoSdkWebpackAliases(packagesDir)
  /** @type {Record<string, string>} */
  const out = {}
  const hooks = aliases['routing-api-hooks-allowlist']
  if (hooks) {
    out['^routing-api-hooks-allowlist$'] = hooks
  }
  const axiosPath = aliases.axios
  if (axiosPath) {
    out['^axios$'] = axiosPath
  }
  return out
}

/**
 * `packages/<name>/` directory names used by `isNonTamaguiMonorepoSdkSource` in web craco (tamagui-loader skip list).
 * Keep aligned with keys above where applicable.
 */
const MONOREPO_WEB_SDK_PACKAGES = [
  'sdk-core',
  'v2-sdk',
  'v3-sdk',
  'permit2-sdk',
  'router-sdk',
  'uniswapx-sdk',
  'token-lists',
  'token-list-bridge-utils',
  'axios',
  'universal-router',
]

/**
 * Workspace SDK sources must not use tamagui-loader (breaks classes / re-exports).
 * Used by apps/web craco and apps/extension webpack — keep rules in sync.
 *
 * @param {string} absPath
 * @returns {boolean}
 */
function isNonTamaguiMonorepoSdkSource(absPath) {
  const n = absPath.replace(/\\/g, '/')
  return MONOREPO_WEB_SDK_PACKAGES.some((pkg) => n.includes(`/packages/${pkg}/src/`))
}

module.exports = {
  REPO_PACKAGES_DIR,
  getMonorepoSdkWebpackAliases,
  getMonorepoSdkJestModuleNameMapper,
  MONOREPO_WEB_SDK_PACKAGES,
  isNonTamaguiMonorepoSdkSource,
}
