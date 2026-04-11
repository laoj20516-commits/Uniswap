#!/usr/bin/env node
/**
 * Pin and replicate forge-std across monorepo Solidity libs.
 *
 * 1) Runs `forge install foundry-rs/forge-std@<tag> --no-git` in packages/permit2 (canonical copy).
 * 2) Copies that tree to every other lib/forge-std path used by this repo.
 *
 * Submodule / vendoring policy: see scripts/git-submodules-strategy.md
 *
 * Env:
 *   FORGE_STD_TAG  — default v1.15.0
 *
 * Flags:
 *   --sync-only    — skip forge install; only copy from packages/permit2/lib/forge-std
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeVendoredTreeLF } from './normalize-vendored-line-endings.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const TAG = process.env.FORGE_STD_TAG || 'v1.15.0'
const PERMIT2 = path.join(ROOT, 'packages', 'permit2')
const SOURCE = path.join(PERMIT2, 'lib', 'forge-std')

/** Paths relative to repo root (must stay in sync with Foundry remappings / nested permit2). */
const DEST_REL = [
  'packages/permit2-sdk/lib/forge-std',
  'packages/permit2-sdk/permit2/lib/forge-std',
  'packages/v4-periphery/lib/permit2/lib/forge-std',
  'packages/v4-periphery/lib/v4-core/lib/forge-std',
  'packages/permit2/lib/forge-gas-snapshot/lib/forge-std',
  'packages/permit2-sdk/permit2/lib/forge-gas-snapshot/lib/forge-std',
  'packages/v4-periphery/lib/permit2/lib/forge-gas-snapshot/lib/forge-std',
  'packages/universal-router/lib/forge-std',
]

function copyForgeStdTree(from, to) {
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
  const result = spawnSync('forge', ['install', `foundry-rs/forge-std@${TAG}`, '--no-git'], {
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
  console.error('Missing forge-std source after install:', SOURCE)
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
      /* dest may be broken symlink; still overwrite */
    }
  }
  console.log('sync forge-std ->', rel)
  copyForgeStdTree(SOURCE, dest)
}

{
  const seen = new Set()
  for (const p of [SOURCE, ...DEST_REL.map((rel) => path.join(ROOT, rel))]) {
    const r = path.resolve(p)
    if (seen.has(r)) continue
    seen.add(r)
    normalizeVendoredTreeLF(r)
  }
  console.log('normalized vendored forge-std trees to LF (reduces git CRLF warnings on Windows)')
}

const pkg = JSON.parse(fs.readFileSync(path.join(SOURCE, 'package.json'), 'utf8'))
console.log(`forge-std synced (${pkg.version || TAG}, tag ${TAG})`)
