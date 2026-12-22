/* eslint-env node */
/**
 * `apps/mobile` Jest cache: `<app>/.jest-cache/mobile-app-jest-cache`
 *
 * @param {string} appRootDir - `__dirname` from `apps/mobile/jest.config.cjs`
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const MOBILE_APP_JEST_CACHE_SUBDIR = 'mobile-app-jest-cache'

function resolveMobileAppJestCacheDirectory(appRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir: appRootDir,
    cacheSubdir: MOBILE_APP_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  MOBILE_APP_JEST_CACHE_SUBDIR,
  resolveMobileAppJestCacheDirectory,
}
