#!/usr/bin/env node
/**
 * Pin contracts/ + lib/ to mainnet UniversalRouterV2 deploy and record track.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const require = createRequire(import.meta.url)
const { writeTrack } = require('./ur-sync-track.cjs')

const COMMIT = 'e1848a7a33b0b80f92460dacdf9491434351fefe'

function run(script, args = []) {
  const r = spawnSync(process.execPath, [path.join(__dirname, script), ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  if (r.status !== 0) {
    process.exit(r.status ?? 1)
  }
}

run('sync-mainnet-deployed-contracts.mjs')
run('sync-mainnet-libs.mjs')
writeTrack('mainnet', { contractsCommit: COMMIT })
run('sync-foundry-optimizer-for-track.cjs', ['--track', 'mainnet'])
console.log('\n[sync:mainnet] done. lib/ pinned for bytecode verify; foundry.toml optimizer restored to 44444444.')
console.log('[sync:mainnet] Optional: UR_OVERLAY_WORKSPACE_V4_PERIPHERY=1 yarn compile (workspace IV4Router; not deploy bytecode).')
