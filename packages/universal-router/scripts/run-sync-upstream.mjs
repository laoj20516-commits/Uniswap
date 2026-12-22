#!/usr/bin/env node
/**
 * Switch to UR upstream main contracts + workspace lib/ (6-field / RouteSigner line).
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(ROOT, '../..')
const require = createRequire(import.meta.url)
const { writeTrack } = require('./ur-sync-track.cjs')

function run(nodeArgs, cwd = ROOT) {
  const r = spawnSync(process.execPath, nodeArgs, { cwd, stdio: 'inherit' })
  if (r.status !== 0) {
    process.exit(r.status ?? 1)
  }
}

run([path.join(__dirname, 'sync-official-contracts.mjs')])
run([path.join(REPO_ROOT, 'scripts/sync-universal-router-libs.mjs'), '--from-upstream'], REPO_ROOT)
writeTrack('upstream')
run([path.join(__dirname, 'sync-foundry-optimizer-for-track.cjs'), '--track', 'upstream'])
console.log('\n[sync:upstream] done. Swap encoding uses 6-field ABI; foundry optimizer → runs=1 for UniversalRouter.')
console.log('[sync:upstream] verify:mainnet-bytecode will NOT match 0x66a98….')
