/* eslint-env node */
/**
 * `apps/web` binding for `jest-cache-directory.cjs` → `resolveJestCacheDirectory`.
 *
 * Craco + `apps/web/jest.config.cjs` import this so the web app keeps one stable temp subdir name.
 * Other packages: require `jest-cache-directory.cjs` with their own `windowsTempSubdir`.
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const WEB_JEST_CACHE_SUBDIR = 'uniswap-interface-jest-cache'

/**
 * @param {string} fallbackCacheDirectory - e.g. Craco `getCacheDirectory('jest')`
 * @returns {string}
 */
function resolveWebJestCacheDirectory(fallbackCacheDirectory) {
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: WEB_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  WEB_JEST_CACHE_SUBDIR,
  resolveWebJestCacheDirectory,
}
