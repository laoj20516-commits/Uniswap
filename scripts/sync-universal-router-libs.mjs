#!/usr/bin/env node
/**
 * Vendor workspace Solidity packages into packages/universal-router/lib/
 * so Foundry (`libs = ['lib']`) and remappings.txt share one tree with the monorepo.
 *
 * Sources (canonical workspace paths):
 *   packages/permit2              → lib/permit2
 *   packages/permit2/lib/solmate  → lib/solmate  (same policy as scripts/sync-solmate.mjs)
 *   packages/v3-periphery         → lib/v3-periphery
 *   packages/v4-periphery         → lib/v4-periphery
 *
 * forge-std is replicated by scripts/sync-forge-std.mjs (not this script).
 *
 * Flags:
 *   --sync-only — copy only; do not run yarn sync:solmate / sync:forge-std first
 */

import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeVendoredTreeLF } from './normalize-vendored-line-endings.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const UR = path.join(ROOT, 'packages', 'universal-router')
const UR_LIB = path.join(UR, 'lib')

const require = createRequire(import.meta.url)
const { readTrack, writeTrack } = require(path.join(UR, 'scripts', 'ur-sync-track.cjs'))

const fromUpstream = process.argv.includes('--from-upstream')
const forceLibs = process.argv.includes('--force')

const track = readTrack()
if (track?.track === 'mainnet' && !fromUpstream && !forceLibs) {
  console.error(
    [
      '[sync-universal-router-libs] BLOCKED: lib/ is pinned to mainnet deploy (see .ur-sync-track.json).',
      '  Mainnet bytecode / 5-field encoding:  yarn workspace @laotl5342/universal-router sync:mainnet',
      '  Then compile without sync:libs:        yarn workspace @laotl5342/universal-router compile',
      '  Switch to UR upstream intentionally:   yarn workspace @laotl5342/universal-router sync:upstream',
      '  Emergency overwrite:                 yarn sync:libs --force  (sets upstream track)',
    ].join('\n'),
  )
  process.exit(1)
}

const SKIP_DIR_NAMES = new Set([
  'node_modules',
  'cache',
  'out',
  'foundry-out',
  '.git',
  '.turbo',
  'artifacts',
  '.forge-snapshots',
  'typechain',
  'dist',
  'coverage',
  '.vscode',
])

/** @type {{ label: string; from: string; to: string }[]} */
const COPIES = [
  { label: 'permit2', from: path.join(ROOT, 'packages', 'permit2'), to: path.join(UR_LIB, 'permit2') },
  {
    label: 'solmate',
    from: path.join(ROOT, 'packages', 'permit2', 'lib', 'solmate'),
    to: path.join(UR_LIB, 'solmate'),
  },
  { label: 'v3-periphery', from: path.join(ROOT, 'packages', 'v3-periphery'), to: path.join(UR_LIB, 'v3-periphery') },
  { label: 'v4-periphery', from: path.join(ROOT, 'packages', 'v4-periphery'), to: path.join(UR_LIB, 'v4-periphery') },
]

function shouldSkip(relPath) {
  if (!relPath) return false
  const parts = relPath.split(path.sep).filter(Boolean)
  return parts.some((p) => SKIP_DIR_NAMES.has(p))
}

/**
 * lib/v3-periphery is vendored from workspace (OZ 3.4 import paths). Universal Router
 * compiles with OZ 5.0.2 — rewrite only the synced copy under lib/, not packages/v3-periphery.
 */
function patchV3PeripheryOpenZeppelinImports(v3LibRoot) {
  const file = path.join(v3LibRoot, 'contracts', 'interfaces', 'INonfungiblePositionManager.sol')
  if (!fs.existsSync(file)) {
    console.warn(`[sync-universal-router-libs] skip OZ patch: missing ${file}`)
    return
  }
  const rewrites = [
    [
      "import '@openzeppelin/contracts/token/ERC721/IERC721Metadata.sol';",
      "import '@openzeppelin/contracts/token/ERC721/extensions/IERC721Metadata.sol';",
    ],
    [
      "import '@openzeppelin/contracts/token/ERC721/IERC721Enumerable.sol';",
      "import '@openzeppelin/contracts/token/ERC721/extensions/IERC721Enumerable.sol';",
    ],
  ]
  let content = fs.readFileSync(file, 'utf8')
  for (const [from, to] of rewrites) {
    content = content.split(from).join(to)
  }
  fs.writeFileSync(file, content)
  console.log('[sync-universal-router-libs] patched lib/v3-periphery for OZ5 ERC721 extensions paths')
}

function copyTree(from, to) {
  if (!fs.existsSync(from)) {
    console.error(`[sync-universal-router-libs] missing source: ${from}`)
    process.exit(1)
  }
  fs.rmSync(to, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.cpSync(from, to, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(from, src)
      return !shouldSkip(rel)
    },
  })
}

const syncOnly = process.argv.includes('--sync-only')

if (!syncOnly) {
  for (const rel of ['scripts/sync-solmate.mjs', 'scripts/sync-forge-std.mjs']) {
    const result = spawnSync(process.execPath, [path.join(ROOT, rel), '--sync-only'], {
      cwd: ROOT,
      stdio: 'inherit',
    })
    if (result.status !== 0) {
      process.exit(result.status ?? 1)
    }
  }
}

for (const { label, from, to } of COPIES) {
  console.log(`[sync-universal-router-libs] ${label}: ${path.relative(ROOT, from)} → ${path.relative(ROOT, to)}`)
  copyTree(from, to)
  normalizeVendoredTreeLF(to)
  if (label === 'v3-periphery') {
    patchV3PeripheryOpenZeppelinImports(to)
  }
}

if (fromUpstream || forceLibs || track?.track !== 'mainnet') {
  writeTrack('upstream')
}

console.log('[sync-universal-router-libs] done')
