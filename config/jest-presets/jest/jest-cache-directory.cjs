/* eslint-env node */
/**
 * Generic Jest `cacheDirectory` resolver for monorepo packages.
 *
 * Priority:
 * 1. `JEST_CACHE_DIRECTORY` (or custom `envVar`) when non-empty
 * 2. Durable package-local cache (all platforms):
 *    - default: `<packageRoot>/.jest-cache/<cacheSubdir>`
 *    - `bare: true`: `<packageRoot>/.jest-cache` (backend)
 *
 * Why not `node_modules/.cache` or `%TEMP%`:
 * - `node_modules/.cache` → Windows AV + parallel workers + atomic renames → EPERM
 * - system `%TEMP%` → often on a full C: drive → ENOSPC mid-suite
 *
 * Root `.gitignore` already lists `.jest-cache/`.
 * IDE: `.vscode/settings.json` excludes `.jest-cache` and maps it to plaintext so opening a
 * transform-cache entry (hex digest on line 1) does not surface false TS1351 diagnostics.
 *
 * **Testing on Windows:** inject `platform` / `getEnv` via optional `runtime` — do not
 * `jest.replaceProperty(process, 'platform', …)` (restore can throw on Windows).
 */
const path = require('path')

/** Env var read before platform defaults; empty/whitespace is ignored. */
const DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR = 'JEST_CACHE_DIRECTORY'

/** Repo-local durable cache folder name. */
const DURABLE_JEST_CACHE_DIRNAME = '.jest-cache'

/**
 * If `candidate` is under `node_modules/.cache` or is `.jest-cache`, return the package root.
 * Otherwise treat `candidate` as the package/app root.
 *
 * @param {string} candidate
 * @returns {string}
 */
function resolvePackageRootDir(candidate) {
  const resolved = path.resolve(candidate)
  const lower = resolved.toLowerCase()
  const nmCacheMarker = `${path.sep}node_modules${path.sep}.cache`.toLowerCase()
  const nmIdx = lower.indexOf(nmCacheMarker)
  if (nmIdx !== -1) {
    return resolved.slice(0, nmIdx)
  }
  if (path.basename(resolved) === DURABLE_JEST_CACHE_DIRNAME) {
    return path.dirname(resolved)
  }
  return resolved
}

/**
 * @param {object} options
 * @param {string} options.packageRootDir - package/app root (`__dirname` from jest.config), or a
 *   legacy CRA/nm-cache path (package root is derived)
 * @param {string} [options.cacheSubdir] - single folder name under `.jest-cache/` (required unless `bare`)
 * @param {boolean} [options.bare=false] - use `<packageRoot>/.jest-cache` with no subdir (backend)
 * @param {string} [options.envVar=DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR]
 * @param {string} [options.fallbackCacheDirectory] - **deprecated** alias: treated as `packageRootDir`
 * @param {string} [options.windowsTempSubdir] - **deprecated** alias for `cacheSubdir`
 * @param {object} [runtime] - test-only `{ platform, getEnv }`
 * @returns {string}
 */
function resolveJestCacheDirectory(options, runtime = {}) {
  const opts = options || {}
  const envVar = opts.envVar || DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR
  const bare = Boolean(opts.bare)

  const packageRootRaw =
    typeof opts.packageRootDir === 'string' && opts.packageRootDir.trim() !== ''
      ? opts.packageRootDir
      : opts.fallbackCacheDirectory

  if (typeof packageRootRaw !== 'string' || packageRootRaw.trim() === '') {
    throw new TypeError(
      'resolveJestCacheDirectory: packageRootDir (or deprecated fallbackCacheDirectory) must be a non-empty string',
    )
  }

  const cacheSubdirRaw = opts.cacheSubdir !== undefined ? opts.cacheSubdir : opts.windowsTempSubdir
  const safeSubdir = path.basename(String(cacheSubdirRaw || '').trim())

  if (!bare && (safeSubdir === '' || safeSubdir === '.' || safeSubdir === '..')) {
    throw new TypeError(
      'resolveJestCacheDirectory: cacheSubdir must resolve to a single safe directory name (unless bare: true)',
    )
  }

  const getEnv = typeof runtime.getEnv === 'function' ? runtime.getEnv : (k) => process.env[k]

  const raw = getEnv(envVar)
  if (raw !== undefined && String(raw).trim() !== '') {
    return path.resolve(String(raw).trim())
  }

  const packageRootDir = resolvePackageRootDir(packageRootRaw)
  if (bare) {
    return path.join(packageRootDir, DURABLE_JEST_CACHE_DIRNAME)
  }
  return path.join(packageRootDir, DURABLE_JEST_CACHE_DIRNAME, safeSubdir)
}

module.exports = {
  DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR,
  DURABLE_JEST_CACHE_DIRNAME,
  resolvePackageRootDir,
  resolveJestCacheDirectory,
}
