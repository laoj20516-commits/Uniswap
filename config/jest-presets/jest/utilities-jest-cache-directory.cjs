/* eslint-env node */
/**
 * `packages/utilities` Jest cache: `<pkg>/.jest-cache/utilities-package-jest-cache`
 *
 * @param {string} packageRootDir - `__dirname` from `packages/utilities/jest.config.cjs`
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const UTILITIES_PACKAGE_JEST_CACHE_SUBDIR = 'utilities-package-jest-cache'

function resolveUtilitiesPackageJestCacheDirectory(packageRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir,
    cacheSubdir: UTILITIES_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  UTILITIES_PACKAGE_JEST_CACHE_SUBDIR,
  resolveUtilitiesPackageJestCacheDirectory,
}
