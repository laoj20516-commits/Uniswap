#!/usr/bin/env node
/**
 * Cross-platform prettier runner (Windows-friendly replacement for prettier.sh).
 *
 * Usage (from a package dir):
 *   node ../../scripts/prettier.mjs           → write (--write)
 *   node ../../scripts/prettier.mjs --write   → write
 *   node ../../scripts/prettier.mjs --check   → check only (CI)
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const checkOnly = args.includes('--check') || args.includes('-c')
// Default is write so VS Code / `yarn format` actually formats; use --check for CI gates.
const mode = checkOnly ? '-c' : '-w'
const callerDir = process.cwd()
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(scriptDir, '..')
const prettierEntry = path.join(repoRoot, 'node_modules', 'prettier', 'bin-prettier.js')
const ignorePath = path.join(repoRoot, '.prettierignore')

const result = spawnSync(
  process.execPath,
  [prettierEntry, mode, callerDir, '--ignore-path', ignorePath],
  {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  },
)

if (result.error) {
  console.error(result.error)
  process.exit(1)
}

process.exit(result.status ?? 1)
