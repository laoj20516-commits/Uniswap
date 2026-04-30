/* eslint-env node */
/**
 * Generic Jest `cacheDirectory` resolver for monorepo packages.
 *
 * Use this from any package’s `jest.config` / build config when you want:
 * - optional env override (same variable for all packages by default), and
 * - on **Windows**, a directory under `os.tmpdir()` instead of `node_modules/.cache`
 *   (AV + parallel workers + atomic cache renames → EPERM).
 *
 * App- or package-specific presets should wrap this with a fixed `windowsTempSubdir`
 * (see `web-jest-cache-directory.cjs`, `uniswap-jest-cache-directory.cjs`, `ui-jest-cache-directory.cjs`,
 * `wallet-jest-cache-directory.cjs`, `utilities-jest-cache-directory.cjs`, `extension-jest-cache-directory.cjs`,
 * `mobile-jest-cache-directory.cjs`, `backend-jest-cache-directory.cjs`).
 *
 * **Testing on Windows:** `process.platform` is non-configurable in many Node builds, so
 * `jest.replaceProperty(process, 'platform', …)` can throw on restore. The optional `runtime`
 * argument injects `platform` / `tmpdir` / `getEnv` instead of mutating globals — that is the
 * reliable fix; there is no supported way to make `process.platform` mockable everywhere.
 */
const os = require('os')
const path = require('path')

/** Env var read before platform defaults; empty/whitespace is ignored. */
const DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR = 'JEST_CACHE_DIRECTORY'

/**
 * @param {object} options
 * @param {string} options.fallbackCacheDirectory - e.g. `<pkg>/node_modules/.cache/jest/`
 * @param {string} options.windowsTempSubdir - single folder name under `os.tmpdir()` (no `..` / separators)
 * @param {string} [options.envVar=DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR] - override env key (advanced)
 * @param {object} [runtime] - optional overrides for **unit tests** only (`platform`, `tmpdir`, `getEnv`).
 *   Use this instead of mocking `process.platform` (read-only on Windows). Jest configs must omit this argument.
 * @returns {string}
 */
function resolveJestCacheDirectory(options, runtime = {}) {
  const {
    fallbackCacheDirectory,
    windowsTempSubdir,
    envVar = DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR,
  } = options || {}

  if (typeof fallbackCacheDirectory !== 'string' || fallbackCacheDirectory.trim() === '') {
    throw new TypeError('resolveJestCacheDirectory: fallbackCacheDirectory must be a non-empty string')
  }

  const sub = String(windowsTempSubdir || '').trim()
  const safeSubdir = path.basename(sub)
  if (safeSubdir === '' || safeSubdir === '.' || safeSubdir === '..') {
    throw new TypeError(
      'resolveJestCacheDirectory: windowsTempSubdir must resolve to a single safe directory name',
    )
  }

  const getEnv = typeof runtime.getEnv === 'function' ? runtime.getEnv : (k) => process.env[k]
  const platform = runtime.platform !== undefined ? runtime.platform : process.platform
  const tmpdirFn = typeof runtime.tmpdir === 'function' ? runtime.tmpdir : () => os.tmpdir()

  const raw = getEnv(envVar)
  if (raw !== undefined && String(raw).trim() !== '') {
    return path.resolve(String(raw).trim())
  }

  if (platform === 'win32') {
    return path.join(tmpdirFn(), safeSubdir)
  }

  return fallbackCacheDirectory
}

module.exports = {
  DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR,
  resolveJestCacheDirectory,
}
