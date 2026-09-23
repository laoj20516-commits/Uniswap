#!/usr/bin/env node
/**
 * Runs `turbo run typecheck` for Hardhat packages that depend on generated `typechain/`
 * (see turbo.json: `@laotl5342/v3-core#typecheck`, `@laotl5342/v3-staker#typecheck`,
 * `@laotl5342/v3-periphery#typecheck`).
 * Turbo runs `compile` → `generate-types` (TypeChain CLI) → `tsc` where configured.
 *
 * Usage (from repo root):
 *   yarn g:typecheck:hardhat-contracts
 *   yarn g:typecheck:hardhat-contracts --force
 *
 * `--force` is a Turbo flag (bust cache). Do not forward it to package `typecheck` scripts
 * (`tsc --noEmit` rejects `--force` unless `--build`).
 */
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')

const DEFAULT_FILTERS = ['@laotl5342/v3-core', '@laotl5342/v3-staker', '@laotl5342/v3-periphery']

function main() {
  const raw = process.argv.slice(2).filter((a) => a !== '--')
  const force = raw.includes('--force')
  const extra = raw.filter((a) => a !== '--force')

  const args = ['turbo', 'run', 'typecheck']
  if (force) {
    args.push('--force')
  }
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
