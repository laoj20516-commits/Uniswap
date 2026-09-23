#!/usr/bin/env node
/**
 * Mainnet/upstream compile pipeline (see docs/dependency-alignment.md):
 * - ensure .ur-sync-track.json (auto sync:mainnet when missing on mainnet line)
 * - mainnet: use pinned lib/ from sync-mainnet-libs (bytecode-aligned); optional workspace v4 overlay
 * - Hardhat + typechain + ERC20 test stub
 * - optional `forge build` when Foundry is installed
 */
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')
const { readTrack, ensureTrack } = require('./ur-sync-track.cjs')

const ROOT = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'

function runNode(script, args = []) {
  const result = spawnSync(process.execPath, [path.join(__dirname, script), ...args], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: isWin,
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function runYarn(script) {
  const result = spawnSync('yarn', [script], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
    shell: isWin,
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

const existing = readTrack()
const track = existing?.track ?? 'mainnet'
ensureTrack(track, {
  strict: Boolean(existing),
  autoSync: !existing && track === 'mainnet',
})

const V4_PERIPHERY_PIN = path.join(ROOT, 'lib', 'v4-periphery', '.ur-lib-pin')

if (track === 'mainnet') {
  if (process.env.UR_OVERLAY_WORKSPACE_V4_PERIPHERY === '1') {
    runNode('sync-mainnet-v4-periphery-lib.mjs')
  } else {
    if (!fs.existsSync(V4_PERIPHERY_PIN)) {
      console.log('[run-compile] mainnet lib/ not pinned — running sync-mainnet-libs.mjs')
      runNode('sync-mainnet-libs.mjs')
    }
  }
}

runNode('write-remappings.cjs')
runNode('sync-foundry-optimizer-for-track.cjs')

runYarn('compile:hardhat')
runNode('optional-forge-build.cjs')
