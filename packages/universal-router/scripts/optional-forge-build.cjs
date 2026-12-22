#!/usr/bin/env node
/**
 * Run `forge build` when Foundry is installed; otherwise skip (exit 0).
 * Mainnet bytecode verify uses Hardhat artifacts + pinned immutableReferences fallback.
 */
const path = require('path')
const { spawnSync } = require('child_process')
const { isForgeAvailable, resolveForgeExecutable } = require('./resolve-forge.cjs')

const PACKAGE_ROOT = path.resolve(__dirname, '..')

function main() {
  if (!isForgeAvailable()) {
    console.warn(
      '[optional-forge-build] forge not found — skipping forge build.',
    )
    console.warn(
      '[optional-forge-build] Hardhat compile is enough for verify:mainnet-bytecode (default --artifact=hardhat).',
    )
    console.warn(
      '[optional-forge-build] Install Foundry for forge tests: https://book.getfoundry.sh/getting-started/installation',
    )
    console.warn(
      '[optional-forge-build] Or set FOUNDRY_BIN to the full path of forge.exe',
    )
    process.exit(0)
  }

  // Mainnet pin (e1848a7a) is pre–RouteSigner / pre–minHopPriceX36; committed foundry tests
  // often target upstream. Hardhat artifacts are enough for CI gate + bytecode verify.
  const { readTrack } = require('./ur-sync-track.cjs')
  if (readTrack()?.track === 'mainnet' && process.env.UR_REQUIRE_FORGE !== '1') {
    console.warn(
      '[optional-forge-build] skipping forge build on mainnet track (foundry tests may target upstream).',
    )
    console.warn(
      '[optional-forge-build] Set UR_REQUIRE_FORGE=1 or switch track with yarn sync:upstream to run forge.',
    )
    process.exit(0)
  }

  const forge = resolveForgeExecutable()
  const result = spawnSync(forge, ['build'], {
    cwd: PACKAGE_ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32' && forge === 'forge',
    env: process.env,
  })
  if (result.status !== 0) {
    console.warn(
      '[optional-forge-build] forge build failed — continuing (Hardhat artifacts are sufficient for compile / verify:mainnet-bytecode).',
    )
    console.warn(
      '[optional-forge-build] Fix remappings/lib/ or set UR_REQUIRE_FORGE=1 to fail hard.',
    )
    if (process.env.UR_REQUIRE_FORGE === '1') {
      process.exit(result.status ?? 1)
    }
  }
  process.exit(0)
}

main()
