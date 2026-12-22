/* eslint-env node */
/**
 * `backend` Jest cache: `<backend>/.jest-cache` (bare; no subdir).
 *
 * @param {string} packageRootDir - `__dirname` from `backend/jest.config.js`
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const BACKEND_JEST_CACHE_SUBDIR = 'backend-jest-cache'

function resolveBackendJestCacheDirectory(packageRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir,
    bare: true,
  })
}

module.exports = {
  BACKEND_JEST_CACHE_SUBDIR,
  resolveBackendJestCacheDirectory,
}
