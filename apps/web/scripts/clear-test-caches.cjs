/* eslint-env node */
/**
 * Remove Jest-related caches for apps/web (local `node_modules/.cache` + Windows temp cache from jest.config.cjs).
 * Usage: `yarn test:clear-cache` (from apps/web).
 */
const fs = require('fs')
const os = require('os')
const path = require('path')

const appRoot = path.join(__dirname, '..')
const targets = [
  path.join(appRoot, 'node_modules', '.cache'),
  path.join(os.tmpdir(), 'uniswap-interface-jest-cache'),
]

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
