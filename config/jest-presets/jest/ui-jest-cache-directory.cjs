/* eslint-env node */
/**
 * `packages/ui` Jest cache: `jest-cache-directory.cjs` on Windows (unique temp subdir).
 *
 * @param {string} packageRootDir - `__dirname` from `packages/ui/jest.config.cjs`
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const UI_PACKAGE_JEST_CACHE_SUBDIR = 'ui-package-jest-cache'

function resolveUiPackageJestCacheDirectory(packageRootDir) {
  const fallbackCacheDirectory = path.join(packageRootDir, 'node_modules', '.cache', 'jest')
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: UI_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  UI_PACKAGE_JEST_CACHE_SUBDIR,
  resolveUiPackageJestCacheDirectory,
}
