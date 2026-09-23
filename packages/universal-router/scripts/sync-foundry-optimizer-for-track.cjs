#!/usr/bin/env node
/**
 * Patch foundry.toml optimizer settings for the active UR sync track.
 * - mainnet: high runs (44444444) for bytecode verify vs 0x66a98…
 * - upstream: official UR main (runs 4444 + UniversalRouter restriction runs=1)
 *
 * Usage:
 *   node scripts/sync-foundry-optimizer-for-track.cjs
 *   node scripts/sync-foundry-optimizer-for-track.cjs --track mainnet|upstream
 *
 * Called from sync:mainnet / sync:upstream (immediate) and yarn compile (idempotent).
 */
const fs = require('fs')
const path = require('path')
const { readTrack } = require('./ur-sync-track.cjs')

const ROOT = path.resolve(__dirname, '..')
const FOUNDRY = path.join(ROOT, 'foundry.toml')

const MAINNET_BLOCK = `optimizer_runs = 44444444
fs_permissions = [{ access = "read", path = "./script/deployParameters/"}]

# Keep RPC storage caching on (do not set no_storage_caching).
# forge cache: ~/.foundry/cache/rpc/<chain>/<block> as a **file**.
# anvil cache: apps/web/cache/foundry-home (FOUNDRY_DIR) — separate home, no path conflict.
[profile.default.rpc_storage_caching]
chains = "all"
endpoints = "remote"

additional_compiler_profiles = [
  { name = "manager", via_ir = true, optimizer_runs = 30000 },
]

compilation_restrictions = [
  { paths = "lib/v4-periphery/src/PositionManager.sol", optimizer_runs = 30000 },
]`

const UPSTREAM_BLOCK = `optimizer_runs = 4444
fs_permissions = [{ access = "read", path = "./script/deployParameters/"}]

# Keep RPC storage caching on (do not set no_storage_caching).
# forge cache: ~/.foundry/cache/rpc/<chain>/<block> as a **file**.
# anvil cache: apps/web/cache/foundry-home (FOUNDRY_DIR) — separate home, no path conflict.
[profile.default.rpc_storage_caching]
chains = "all"
endpoints = "remote"

additional_compiler_profiles = [
  { name = "manager", via_ir = true, optimizer_runs = 30000 },
  { name = "universal-router", via_ir = true, optimizer_runs = 1 },
]

compilation_restrictions = [
  { paths = "lib/v4-periphery/src/PositionManager.sol", optimizer_runs = 30000 },
  { paths = "contracts/UniversalRouter.sol", optimizer_runs = 1 },
]`

function parseTrackArg(argv) {
  const i = argv.indexOf('--track')
  if (i >= 0 && argv[i + 1]) {
    const t = argv[i + 1]
    if (t !== 'mainnet' && t !== 'upstream') {
      console.error(`[sync-foundry-optimizer] invalid --track ${t} (use mainnet|upstream)`)
      process.exit(1)
    }
    return t
  }
  return null
}

function applyTrack(track) {
  const block = (track === 'upstream' ? UPSTREAM_BLOCK : MAINNET_BLOCK).trimEnd()
  const toml = fs.readFileSync(FOUNDRY, 'utf8')
  const match = toml.match(/optimizer_runs = [\s\S]*?compilation_restrictions = \[[\s\S]*?\]/)
  if (!match) {
    console.warn('[sync-foundry-optimizer] pattern not matched — foundry.toml left unchanged')
    return false
  }
  if (match[0] === block) {
    console.log(`[sync-foundry-optimizer] track=${track} (already applied)`)
    return true
  }
  fs.writeFileSync(FOUNDRY, toml.replace(match[0], block))
  console.log(`[sync-foundry-optimizer] track=${track} (optimizer block updated)`)
  return true
}

function main() {
  const fromArg = parseTrackArg(process.argv.slice(2))
  const track = fromArg ?? readTrack()?.track ?? 'mainnet'
  applyTrack(track)
}

module.exports = { applyTrack, MAINNET_BLOCK, UPSTREAM_BLOCK }

if (require.main === module) {
  main()
}
