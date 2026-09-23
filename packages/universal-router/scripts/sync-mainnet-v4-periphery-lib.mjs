#!/usr/bin/env node
/**
 * Overlay lib/v4-periphery from workspace packages/v4-periphery on the mainnet track.
 *
 * Optional workspace overlay — NOT used for mainnet bytecode verify (default compile uses
 * sync-mainnet-libs pins). Set UR_OVERLAY_WORKSPACE_V4_PERIPHERY=1 to copy
 * packages/v4-periphery when testing ahead-of-deploy IV4Router changes.
 *
 * See docs/dependency-alignment.md and sync-tracks.md.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { normalizeVendoredTreeLF } from '../../../scripts/normalize-vendored-line-endings.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const UR_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(UR_ROOT, '..', '..')
const require = createRequire(import.meta.url)
const { readTrack } = require('./ur-sync-track.cjs')

const WORKSPACE_V4 = path.join(REPO_ROOT, 'packages', 'v4-periphery')
const TARGET = path.join(UR_ROOT, 'lib', 'v4-periphery')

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

function shouldSkip(relPath) {
  if (!relPath) return false
  const parts = relPath.split(path.sep).filter(Boolean)
  return parts.some((p) => SKIP_DIR_NAMES.has(p))
}

function copyTree(from, to) {
  if (!fs.existsSync(from)) {
    console.error(`[sync-mainnet-v4-periphery-lib] missing source: ${from}`)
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
  normalizeVendoredTreeLF(to)
}

function main() {
  const track = readTrack()?.track ?? 'mainnet'
  if (track !== 'mainnet') {
    console.log(`[sync-mainnet-v4-periphery-lib] skip (track=${track}; upstream uses sync:libs)`)
    return
  }

  console.log(
    `[sync-mainnet-v4-periphery-lib] ${path.relative(REPO_ROOT, WORKSPACE_V4)} → ${path.relative(REPO_ROOT, TARGET)}`,
  )
  copyTree(WORKSPACE_V4, TARGET)
  console.log('[sync-mainnet-v4-periphery-lib] done')
}

main()
