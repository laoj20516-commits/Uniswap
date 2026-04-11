/* eslint-env node */
/**
 * `packages/uniswap` Jest cache: `jest-cache-directory.cjs` on Windows (unique temp subdir).
 *
 * @param {string} packageRootDir - `__dirname` from `packages/uniswap/jest.config.js`
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const UNISWAP_PACKAGE_JEST_CACHE_SUBDIR = 'uniswap-package-jest-cache'

function resolveUniswapPackageJestCacheDirectory(packageRootDir) {
  const fallbackCacheDirectory = path.join(packageRootDir, 'node_modules', '.cache', 'jest')
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: UNISWAP_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  UNISWAP_PACKAGE_JEST_CACHE_SUBDIR,
  resolveUniswapPackageJestCacheDirectory,
}
