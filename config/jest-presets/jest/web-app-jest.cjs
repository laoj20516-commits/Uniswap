/* eslint-env node */
const { getMonorepoSdkJestModuleNameMapper } = require('../../monorepo-webpack-sdk-aliases.cjs')
const {
  DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR,
  resolveJestCacheDirectory,
} = require('./jest-cache-directory.cjs')
const {
  WEB_JEST_CACHE_SUBDIR,
  resolveWebJestCacheDirectory,
} = require('./web-jest-cache-directory.cjs')

/**
 * Shared Jest defaults for `apps/web` (CRA + Craco).
 *
 * `getMonorepoSdkJestModuleNameMapper` 由 `config/monorepo-webpack-sdk-aliases.cjs` 提供并在此转发，
 * 与 webpack alias、`config/tsconfig/workspace-packages.json` 中同名 path 一致。
 *
 * Jest 29 splits options into **globalConfig** vs **projectConfig** (`jest-config` `groupOptions`).
 * When the web app is loaded as a **project** (e.g. `web-root.config.cjs` → `projects`),
 * validation uses `initialProjectOptions`, which does **not** allow `testTimeout` or `watchPlugins`.
 * Those belong on the **root** config or on the CLI.
 *
 * @see `node_modules/jest-config/build/ValidConfig.js` (`initialOptions` vs `initialProjectOptions`)
 */
const WEB_APP_JEST_TEST_TIMEOUT_MS = 15_000

/**
 * Remove keys that are valid on a standalone root Jest config but rejected when this object
 * is validated as a **project** config (multi-project / `projects` in parent).
 */
function stripGlobalOnlyJestKeys(config) {
  const next = {
    ...config,
  }
  delete next.watchPlugins
  delete next.testTimeout
  return next
}

module.exports = {
  WEB_APP_JEST_TEST_TIMEOUT_MS,
  stripGlobalOnlyJestKeys,
  getMonorepoSdkJestModuleNameMapper,
  DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR,
  resolveJestCacheDirectory,
  WEB_JEST_CACHE_SUBDIR,
  resolveWebJestCacheDirectory,
}
