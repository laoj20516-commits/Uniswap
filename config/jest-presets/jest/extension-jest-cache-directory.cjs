/* eslint-env node */
/**
 * `apps/extension` Jest cache: `<app>/.jest-cache/extension-app-jest-cache`
 *
 * @param {string} appRootDir - `__dirname` from `apps/extension/jest.config.js`
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const EXTENSION_APP_JEST_CACHE_SUBDIR = 'extension-app-jest-cache'

function resolveExtensionAppJestCacheDirectory(appRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir: appRootDir,
    cacheSubdir: EXTENSION_APP_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  EXTENSION_APP_JEST_CACHE_SUBDIR,
  resolveExtensionAppJestCacheDirectory,
}
