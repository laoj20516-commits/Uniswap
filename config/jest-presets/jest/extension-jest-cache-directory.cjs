/* eslint-env node */
/**
 * `apps/extension` Jest cache: `jest-cache-directory.cjs` on Windows (unique temp subdir).
 *
 * @param {string} appRootDir - `__dirname` from `apps/extension/jest.config.js`
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const EXTENSION_APP_JEST_CACHE_SUBDIR = 'extension-app-jest-cache'

function resolveExtensionAppJestCacheDirectory(appRootDir) {
  const fallbackCacheDirectory = path.join(appRootDir, 'node_modules', '.cache', 'jest')
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: EXTENSION_APP_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  EXTENSION_APP_JEST_CACHE_SUBDIR,
  resolveExtensionAppJestCacheDirectory,
}
