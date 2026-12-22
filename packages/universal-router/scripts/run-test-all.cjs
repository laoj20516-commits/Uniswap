#!/usr/bin/env node
/**
 * Full test suite: Hardhat (TS) then Forge (Solidity), with snapshot updates enabled.
 * Used by `yarn test:all` and `turbo run test:all` (turbo should not also depend on test:hardhat/test:forge).
 */
const path = require('path')
const { spawnSync } = require('child_process')
const { isForgeAvailable } = require('./resolve-forge.cjs')

const ROOT = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'

process.env.UPDATE_SNAPSHOT = '1'

function run(script) {
  const result = spawnSync('yarn', [script], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
    shell: isWin,
  })
  if (result.error) {
    console.error(`run-test-all: failed to start yarn ${script}:`, result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

run('test:hardhat')

if (isForgeAvailable()) {
  run('test:forge')
} else {
  console.warn('[run-test-all] forge not found — skipping test:forge.')
  console.warn(
    '[run-test-all] Install Foundry: https://book.getfoundry.sh/getting-started/installation',
  )
  console.warn('[run-test-all] Or set FOUNDRY_BIN to the full path of forge.exe')
  console.warn('[run-test-all] Set UR_REQUIRE_FORGE=1 to fail when forge is missing.')
  if (process.env.UR_REQUIRE_FORGE === '1') {
    process.exit(1)
  }
}
