/* eslint-env node */
/**
 * `apps/web` binding: `<apps/web>/.jest-cache/uniswap-interface-jest-cache`
 *
 * @param {string} appRootDir - `apps/web` root, or a legacy CRA `node_modules/.cache/jest` path
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const WEB_JEST_CACHE_SUBDIR = 'uniswap-interface-jest-cache'

function resolveWebJestCacheDirectory(appRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir: appRootDir,
    cacheSubdir: WEB_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  WEB_JEST_CACHE_SUBDIR,
  resolveWebJestCacheDirectory,
}
