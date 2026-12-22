/**
 * Load monorepo env layers into `process.env` (idempotent).
 *
 * Order (later file overrides earlier; shell/CI-exported keys win over all files):
 * 1. `.env.defaults`
 * 2. `.env`
 * 3. `.env.local`
 *
 * Matches apps/web anvil / Playwright layering. Always applies `.env` / `.env.local`
 * (unlike backend test mode) so Hardhat/Forge fork tooling can read local archive RPC
 * and HTTP(S)_PROXY.
 */
const fs = require('fs')
const path = require('path')
const dotenv = require('dotenv')
const { findRepoRootWithEnvDefaults } = require('./resolve-repo-env-defaults.cjs')

let loaded = false

function loadRepoEnvLayered(startDir = __dirname) {
  if (loaded) return findRepoRootWithEnvDefaults(startDir)

  const shellSnapshot = { ...process.env }
  const shellKeys = new Set(Object.keys(process.env))

  loaded = true
  const repoRoot = findRepoRootWithEnvDefaults(startDir)
  if (!repoRoot) {
    throw new Error(`[env] .env.defaults not found from: ${path.resolve(startDir)}`)
  }

  for (const name of ['.env.defaults', '.env', '.env.local']) {
    const envPath = path.join(repoRoot, name)
    if (!fs.existsSync(envPath)) continue
    const parsed = dotenv.parse(fs.readFileSync(envPath))
    for (const [key, value] of Object.entries(parsed)) {
      process.env[key] = value
    }
  }

  for (const key of shellKeys) {
    if (shellSnapshot[key] !== undefined) {
      process.env[key] = shellSnapshot[key]
    }
  }

  return repoRoot
}

function resetLoadRepoEnvLayeredForTests() {
  loaded = false
}

module.exports = {
  loadRepoEnvLayered,
  resetLoadRepoEnvLayeredForTests,
}
