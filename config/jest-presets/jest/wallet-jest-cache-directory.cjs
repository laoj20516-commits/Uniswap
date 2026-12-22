/* eslint-env node */
/**
 * `packages/wallet` Jest cache: `jest-cache-directory.cjs` on Windows (unique temp subdir).
 *
 * @param {string} packageRootDir - `__dirname` from `packages/wallet/jest.config.cjs`
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('./jest-cache-directory.cjs')

const WALLET_PACKAGE_JEST_CACHE_SUBDIR = 'wallet-package-jest-cache'

function resolveWalletPackageJestCacheDirectory(packageRootDir) {
  const fallbackCacheDirectory = path.join(packageRootDir, 'node_modules', '.cache', 'jest')
  return resolveJestCacheDirectory({
    fallbackCacheDirectory,
    windowsTempSubdir: WALLET_PACKAGE_JEST_CACHE_SUBDIR,
  })
}

module.exports = {
  WALLET_PACKAGE_JEST_CACHE_SUBDIR,
  resolveWalletPackageJestCacheDirectory,
}
