#!/usr/bin/env node
/**
 * Full mainnet bytecode gate for @laotl5342/universal-router.
 *
 * Upstream track correctly refuses plain `verify:mainnet-bytecode`. This script
 * restores the mainnet pin, recompiles (optimizer 44444444), then verifies vs 0x66a98….
 *
 * Usage (package):
 *   yarn check:ur-mainnet:restore
 *
 * Usage (repo root):
 *   yarn g:check:ur-mainnet
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const require = createRequire(import.meta.url)
const { readTrack } = require('./ur-sync-track.cjs')

const isWin = process.platform === 'win32'

function run(cmd, args) {
  const r = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  })
  if (r.status !== 0) {
    process.exit(r.status ?? 1)
  }
}

function runNode(script, args = []) {
  run(process.execPath, [path.join(__dirname, script), ...args])
}

const before = readTrack()?.track ?? '(none)'
console.log(`[check:ur-mainnet:restore] current track=${before}`)

if (before !== 'mainnet') {
  console.log('[check:ur-mainnet:restore] restoring mainnet pin (sync:mainnet)…')
  runNode('run-sync-mainnet.mjs')
} else {
  console.log('[check:ur-mainnet:restore] already on mainnet track — skipping sync:mainnet')
}

console.log('[check:ur-mainnet:restore] compile…')
runNode('run-compile.cjs')

console.log('[check:ur-mainnet:restore] verify:mainnet-bytecode…')
runNode('compare-mainnet-bytecode.cjs')

console.log('\n[check:ur-mainnet:restore] OK — local UniversalRouter matches mainnet 0x66a98… (immutables masked).')
console.log('[check:ur-mainnet:restore] To continue upstream work: yarn sync:upstream && yarn compile')
