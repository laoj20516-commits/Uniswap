/* eslint-env node */
/**
 * `packages/ui` Jest cache: `<pkg>/.jest-cache/ui-package-jest-cache`
 *
 * @param {string} packageRootDir - `__dirname` from `packages/ui/jest.config.cjs`
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const UI_PACKAGE_JEST_CACHE_SUBDIR = 'ui-package-jest-cache'

function resolveUiPackageJestCacheDirectory(packageRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir,
    cacheSubdir: UI_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  UI_PACKAGE_JEST_CACHE_SUBDIR,
  resolveUiPackageJestCacheDirectory,
}
