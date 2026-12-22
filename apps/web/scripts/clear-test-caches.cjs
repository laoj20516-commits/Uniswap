/* eslint-env node */
/**
 * Remove Jest-related caches for apps/web.
 * Clears durable `<app>/.jest-cache/*`, legacy `%TEMP%` / `node_modules/.cache`, and
 * `JEST_CACHE_DIRECTORY` when set.
 *
 * Usage: `yarn test:clear-cache` (from apps/web).
 */
const fs = require('fs')
const os = require('os')
const path = require('path')

const {
  WEB_JEST_CACHE_SUBDIR,
  resolveWebJestCacheDirectory,
} = require('../../../config/jest-presets/jest/web-jest-cache-directory.cjs')

const appRoot = path.join(__dirname, '..')

const targets = new Set([
  path.join(appRoot, 'node_modules', '.cache'),
  path.join(appRoot, '.jest-cache'),
  path.join(appRoot, '.jest-cache', WEB_JEST_CACHE_SUBDIR),
  path.join(appRoot, '.jest-cache', 'cloud-jest'),
  path.join(appRoot, '.jest-cache', 'cloud-functions-utils-jest'),
  // Legacy Windows default (system TEMP)
  path.join(os.tmpdir(), WEB_JEST_CACHE_SUBDIR),
  resolveWebJestCacheDirectory(appRoot),
])

const envCache = process.env.JEST_CACHE_DIRECTORY
if (envCache && String(envCache).trim() !== '') {
  targets.add(path.resolve(String(envCache).trim()))
}

for (const dir of targets) {
  try {
    fs.rmSync(dir, { recursive: true, force: true })
    process.stdout.write(`removed ${dir}\n`)
  } catch (e) {
    if (e && e.code !== 'ENOENT') {
      process.stderr.write(`${dir}: ${e.message}\n`)
    }
  }
}
