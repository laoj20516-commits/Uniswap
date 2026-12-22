#!/usr/bin/env node
/**
 * Runs `turbo run typecheck` for Hardhat packages that depend on generated `typechain/`
 * (see turbo.json: `@laotl5342/v3-core#typecheck`, `@laotl5342/v3-staker#typecheck`,
 * `@laotl5342/v3-periphery#typecheck`).
 * Turbo runs `compile` → `generate-types` (TypeChain CLI) → `tsc` where configured.
 *
 * Usage (from repo root):
 *   yarn g:typecheck:hardhat-contracts
 *   node scripts/hardhat-contracts-typecheck.mjs -- --force
 *
 * Extra args are forwarded to turbo (e.g. `--force`, `--continue`).
 */
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')

const DEFAULT_FILTERS = ['@laotl5342/v3-core', '@laotl5342/v3-staker', '@laotl5342/v3-periphery']

function main() {
  const extra = process.argv.slice(2)
  const args = ['turbo', 'run', 'typecheck']
  for (const f of DEFAULT_FILTERS) {
    args.push('--filter', f)
  }
  args.push(...extra)

  execFileSync('yarn', args, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  })
}

main()
