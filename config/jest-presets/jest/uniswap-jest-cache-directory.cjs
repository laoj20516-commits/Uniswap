/* eslint-env node */
/**
 * `packages/uniswap` Jest cache: `<pkg>/.jest-cache/uniswap-package-jest-cache`
 *
 * @param {string} packageRootDir - `__dirname` from `packages/uniswap/jest.config.js`
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const UNISWAP_PACKAGE_JEST_CACHE_SUBDIR = 'uniswap-package-jest-cache'

function resolveUniswapPackageJestCacheDirectory(packageRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir,
    cacheSubdir: UNISWAP_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  UNISWAP_PACKAGE_JEST_CACHE_SUBDIR,
  resolveUniswapPackageJestCacheDirectory,
}
