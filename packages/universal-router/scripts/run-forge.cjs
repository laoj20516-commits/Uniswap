#!/usr/bin/env node
/**
 * Run `forge` with a resolved binary (see resolve-forge.cjs).
 *
 * Usage: node scripts/run-forge.cjs [forge args...]
 * Example: node scripts/run-forge.cjs test -m testExecuteSigned
 *
 * Fork RPC cache: forge 1.3.x uses a **file** at `~/.foundry/cache/rpc/<chain>/<block>`.
 * Anvil uses a **directory** (`…/<block>/storage.json`) under its own `FOUNDRY_DIR`
 * (`apps/web/scripts/run-anvil-fork.mjs` → `apps/web/cache/foundry-home`), so the two
 * never share a path — no rename/repair needed here.
 *
 * EVM isolate: `isolate = true` in foundry.toml.
 */
const path = require('path')
const { spawnSync } = require('child_process')
const { resolveForgeExecutable } = require('./resolve-forge.cjs')

const PACKAGE_ROOT = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'

const { applyHardhatEnv } = require('./resolve-hardhat-env.cjs')
applyHardhatEnv()

const forge = resolveForgeExecutable()
const args = process.argv.slice(2)

if (args.length === 0) {
  console.error('Usage: node scripts/run-forge.cjs <forge-args...>')
  process.exit(1)
}

const result = spawnSync(forge, args, {
  cwd: PACKAGE_ROOT,
  stdio: 'inherit',
  shell: isWin && forge === 'forge',
  env: process.env,
})

process.exit(result.status ?? 1)
