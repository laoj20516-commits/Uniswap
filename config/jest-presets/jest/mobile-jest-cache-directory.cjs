/* eslint-env node */
/**
 * `apps/mobile` Jest cache: `jest-cache-directory.cjs` on Windows (unique temp subdir).
 *
 * @param {string} appRootDir - `__dirname` from `apps/mobile/jest.config.cjs`
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const MOBILE_APP_JEST_CACHE_SUBDIR = 'mobile-app-jest-cache'

function resolveMobileAppJestCacheDirectory(appRootDir) {
  const fallbackCacheDirectory = path.join(appRootDir, 'node_modules', '.cache', 'jest')
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: MOBILE_APP_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  MOBILE_APP_JEST_CACHE_SUBDIR,
  resolveMobileAppJestCacheDirectory,
}
