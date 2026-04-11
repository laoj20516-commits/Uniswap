const fs = require('fs')
const path = require('path')

/**
 * Load `packages/smart-order-router/.env` then `.env.local` into `process.env`.
 * Shell-provided variables win over `.env`; `.env.local` overrides `.env` for keys it sets.
 *
 * Used by: bin/cli, Jest (setupFiles), Hardhat, and re-exported from load-package-env.mjs.
 *
 * @param {string} rootDir - package root (directory that contains `.env`)
 */
function loadPackageEnv(rootDir) {
  for (const name of ['.env', '.env.local']) {
    const p = path.join(rootDir, name)
    if (!fs.existsSync(p)) continue
    const override = name === '.env.local'
    const txt = fs.readFileSync(p, 'utf8')
    for (const line of txt.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq <= 0) continue
      const key = trimmed.slice(0, eq).trim()
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
      let val = trimmed.slice(eq + 1).trim()
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1)
      }
      if (override || process.env[key] === undefined) {
        process.env[key] = val
      }
    }
  }
}

module.exports = loadPackageEnv
