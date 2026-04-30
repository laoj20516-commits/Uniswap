/* eslint-env node */
/**
 * `backend` Jest cache: 与 `uniswap-jest-cache-directory.cjs` / `wallet-jest-cache-directory.cjs`
 * 共用 `jest-cache-directory.cjs`（Windows 下用 os.tmpdir 子目录，避免 EPERM）。
 *
 * 非 Windows 的 fallback 保持为 `<backend>/.jest-cache`（与历史行为一致，避免与 hoisted node_modules 争用缓存）。
 *
 * @param {string} packageRootDir - `__dirname` from `backend/jest.config.js`
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const BACKEND_JEST_CACHE_SUBDIR = 'backend-jest-cache'

function resolveBackendJestCacheDirectory(packageRootDir) {
  const fallbackCacheDirectory = path.join(packageRootDir, '.jest-cache')
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: BACKEND_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  BACKEND_JEST_CACHE_SUBDIR,
  resolveBackendJestCacheDirectory,
}
