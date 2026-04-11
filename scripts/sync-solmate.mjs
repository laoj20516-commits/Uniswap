#!/usr/bin/env node
/**
 * Vendor `transmissions11/solmate` across monorepo Solidity libs.
 *
 * 1) Optionally runs `forge install transmissions11/solmate@<ref> --no-git` in packages/permit2 (canonical copy).
 * 2) Copies that tree to every other lib/solmate path.
 *
 * Policy: see scripts/git-submodules-strategy.md (solmate is fully vendored; no root submodule).
 *
 * Env:
 *   SOLMATE_REF — branch or tag (default: main)
 *
 * Flags:
 *   --sync-only — skip forge install; only copy from packages/permit2/lib/solmate
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeVendoredTreeLF } from './normalize-vendored-line-endings.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const REF = process.env.SOLMATE_REF || 'main'
const PERMIT2 = path.join(ROOT, 'packages', 'permit2')
const SOURCE = path.join(PERMIT2, 'lib', 'solmate')

const DEST_REL = [
  'packages/permit2-sdk/lib/solmate',
  'packages/permit2-sdk/permit2/lib/solmate',
  'packages/v4-periphery/lib/permit2/lib/solmate',
  'packages/v4-periphery/lib/v4-core/lib/solmate',
]

function copyTree(from, to) {
  fs.rmSync(to, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.cpSync(from, to, { recursive: true })
}

const syncOnly = process.argv.includes('--sync-only')

if (!syncOnly) {
  if (!fs.existsSync(path.join(PERMIT2, 'foundry.toml'))) {
    console.error('Expected foundry.toml at', PERMIT2)
    process.exit(1)
  }
  const solPath = SOURCE
  if (fs.existsSync(solPath)) {
    fs.rmSync(solPath, { recursive: true, force: true })
  }
  const result = spawnSync('forge', ['install', `transmissions11/solmate@${REF}`, '--no-git'], {
    cwd: PERMIT2,
    stdio: 'inherit',
    env: { ...process.env },
    shell: process.platform === 'win32',
  })
  if (result.error) {
    console.error(result.error)
    process.exit(1)
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

if (!fs.existsSync(SOURCE)) {
  console.error('Missing solmate source:', SOURCE)
  process.exit(1)
}

const sourceReal = fs.realpathSync(SOURCE)

for (const rel of DEST_REL) {
  const dest = path.join(ROOT, rel)
  if (fs.existsSync(dest)) {
    try {
      if (fs.realpathSync(dest) === sourceReal) {
        continue
      }
    } catch {
      /* broken path */
    }
  }
  console.log('sync solmate ->', rel)
  copyTree(SOURCE, dest)
}

{
  const seen = new Set()
  for (const p of [SOURCE, ...DEST_REL.map((rel) => path.join(ROOT, rel))]) {
    const r = path.resolve(p)
    if (seen.has(r)) continue
    seen.add(r)
    normalizeVendoredTreeLF(r)
  }
  console.log('normalized vendored solmate trees to LF (reduces git CRLF warnings on Windows)')
}

const pkgPath = path.join(SOURCE, 'package.json')
let ver = REF
if (fs.existsSync(pkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    if (pkg.version) ver = pkg.version
  } catch {
    /* ignore */
  }
}
console.log(`solmate synced (ref ${REF}, package version ${ver})`)
