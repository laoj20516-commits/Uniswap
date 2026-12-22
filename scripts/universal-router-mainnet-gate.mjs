#!/usr/bin/env node
/**
 * CI / local gate: restore mainnet UR pin if needed, then build (scan) + bytecode verify.
 *
 * Plain `verify:mainnet-bytecode` refuses when track is upstream — that is intentional.
 * This gate is the supported way to leave upstream and prove 0x66a98… parity.
 *
 * Usage (from repo root):
 *   yarn g:check:ur-mainnet
 *   node scripts/universal-router-mainnet-gate.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'

function yarnWorkspace(args) {
  const r = spawnSync('yarn', ['workspace', '@laotl5342/universal-router', ...args], {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  })
  if (r.status !== 0) {
    process.exit(r.status ?? 1)
  }
}

function main() {
  const extra = process.argv.slice(2)

  // Always restore pin before build/verify so a leftover upstream track cannot fail CI.
  yarnWorkspace(['check:ur-mainnet:restore'])

  // Dist + encoding scan on mainnet track (restore already compiled; build reuses artifacts when cache-friendly).
  const args = [
    'turbo',
    'run',
    'build',
    '--filter',
    '@laotl5342/universal-router',
    ...extra,
  ]
  execFileSync('yarn', args, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  })
}

main()
