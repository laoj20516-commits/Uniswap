/* eslint-env node */
/**
 * `packages/wallet` Jest cache: `<pkg>/.jest-cache/wallet-package-jest-cache`
 *
 * @param {string} packageRootDir - `__dirname` from `packages/wallet/jest.config.cjs`
 */
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const WALLET_PACKAGE_JEST_CACHE_SUBDIR = 'wallet-package-jest-cache'

function resolveWalletPackageJestCacheDirectory(packageRootDir) {
  return resolveJestCacheDirectory({
    packageRootDir,
    cacheSubdir: WALLET_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  WALLET_PACKAGE_JEST_CACHE_SUBDIR,
  resolveWalletPackageJestCacheDirectory,
}
