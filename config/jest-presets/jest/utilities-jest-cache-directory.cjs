/* eslint-env node */
/**
 * `packages/utilities` Jest cache: `jest-cache-directory.cjs` on Windows (unique temp subdir).
 *
 * @param {string} packageRootDir - `__dirname` from `packages/utilities/jest.config.cjs`
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const UTILITIES_PACKAGE_JEST_CACHE_SUBDIR = 'utilities-package-jest-cache'

function resolveUtilitiesPackageJestCacheDirectory(packageRootDir) {
  const fallbackCacheDirectory = path.join(packageRootDir, 'node_modules', '.cache', 'jest')
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: UTILITIES_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  UTILITIES_PACKAGE_JEST_CACHE_SUBDIR,
  resolveUtilitiesPackageJestCacheDirectory,
}
