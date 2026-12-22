#!/usr/bin/env node
/**
 * Scan monorepo for Universal Router swap calldata that may omit minHopPriceX36 (6th param).
 *
 * Usage: node scripts/scan-ur-encoding-paths.mjs
 * Exit 1 when actionable issues are found.
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../../..')
const UR_PKG = path.resolve(__dirname, '..')
const TRACK_FILE = path.join(UR_PKG, '.ur-sync-track.json')

function readSyncTrack() {
  if (!fs.existsSync(TRACK_FILE)) return null
  try {
    return JSON.parse(fs.readFileSync(TRACK_FILE, 'utf8'))
  } catch {
    return null
  }
}

const syncTrack = readSyncTrack()
const isMainnetTrack = syncTrack?.track !== 'upstream'

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'artifacts',
  'typechain',
  'cache',
  'coverage',
  '.turbo',
  'build',
])

/** Legacy 5-field ABI tuples (missing trailing uint256[]). */
const LEGACY_SWAP_ABI_PATTERNS = [
  /\[\s*'address'\s*,\s*'uint256'\s*,\s*'uint256'\s*,\s*'bytes'\s*,\s*'bool'\s*\]/,
  /\[\s*'address'\s*,\s*'uint256'\s*,\s*'uint256'\s*,\s*'address\[\]'\s*,\s*'bool'\s*\]/,
  /\[\s*"address"\s*,\s*"uint256"\s*,\s*"uint256"\s*,\s*"bytes"\s*,\s*"bool"\s*\]/,
  /\[\s*"address"\s*,\s*"uint256"\s*,\s*"uint256"\s*,\s*"address\[\]"\s*,\s*"bool"\s*\]/,
]

/** Solidity: abi.encode(..., path, true|false) without minHopPriceX36 for V2 router tests. */
const SOLIDITY_LEGACY_ENCODE =
  /abi\.encode\([^)]*,\s*path,\s*(true|false)\s*\)/

const issues = []
const warnings = []

function walk(dir, relBase = '') {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const ent of entries) {
    if (SKIP_DIRS.has(ent.name)) continue
    const full = path.join(dir, ent.name)
    const rel = path.join(relBase, ent.name)
    if (ent.isDirectory()) {
      walk(full, rel)
      continue
    }
    const ext = path.extname(ent.name)
    if (!['.ts', '.tsx', '.js', '.mjs', '.cjs', '.sol'].includes(ext)) continue
    scanFile(full, rel)
  }
}

function scanFile(fullPath, relPath) {
  const text = fs.readFileSync(fullPath, 'utf8')
  const lines = text.split('\n')

  // Stale dist planner (5-param ABI, no normalizeSwapParameters)
  if (relPath.replace(/\\/g, '/').endsWith('packages/universal-router/dist/planner.js')) {
    if (
      text.includes("'address[]', \"bool\"]") ||
      (text.includes("'address[]', 'bool']") && !text.includes("'uint256[]'"))
    ) {
      if (!text.includes('normalizeSwapParameters')) {
        issues.push({
          file: relPath,
          line: 1,
          kind: 'stale-dist-planner',
          detail: 'dist/planner.js has legacy 5-param swap ABI; run yarn workspace @laotl5342/universal-router build',
        })
      }
    }
    return
  }

  // Skip node_modules paths that slipped in
  if (relPath.includes('node_modules')) return

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineNo = i + 1

    if (line.includes('normalizeSwapParameters')) continue
    if (line.includes('SWAP_WITH_MIN_HOP_PRICE')) continue
    if (line.includes('uint256[]')) continue
    if (line.includes('minHopPriceX36')) continue
    if (line.includes('new uint256[](0)')) continue
    if (line.includes('EMPTY_MIN_HOP_PRICE')) continue
    if (line.includes('LEGACY_SWAP_ABI')) continue
    const isTestFile = /\.(test|spec)\.[cm]?[jt]sx?$/.test(relPath)
    // Dual-mode encoders: 5-field base ABI + runtime append of minHopPriceX36 (src) or
    // explicit 6-field Hardhat planner. Never flag these as actionable legacy tuples.
    const normalizedRel = relPath.replace(/\\/g, '/')
    const isUrCanonicalEncoder =
      normalizedRel.includes('packages/universal-router/src/planner.ts') ||
      normalizedRel.includes('packages/universal-router/src/commandParser.ts') ||
      normalizedRel.includes('packages/universal-router/test/integration-tests/shared/planner.ts')
    if (isUrCanonicalEncoder) continue

    for (const re of LEGACY_SWAP_ABI_PATTERNS) {
      if (isTestFile) continue
      if (re.test(line)) {
        issues.push({
          file: relPath,
          line: lineNo,
          kind: 'legacy-abi-tuple',
          detail: line.trim().slice(0, 120),
        })
        break
      }
    }

    if (
      fullPath.endsWith('.sol') &&
      SOLIDITY_LEGACY_ENCODE.test(line) &&
      !(isMainnetTrack && relPath.replace(/\\/g, '/').startsWith('packages/universal-router/'))
    ) {
      issues.push({
        file: relPath,
        line: lineNo,
        kind: 'solidity-5-param-encode',
        detail: line.trim().slice(0, 120),
      })
    }
  }

  // Production encode via outdated @uniswap/universal-router-sdk (no 6th param in COMMAND_DEFINITION)
  if (
    relPath.includes('backend/') &&
    text.includes('@uniswap/universal-router-sdk') &&
    (text.includes('RoutePlanner') || text.includes('createCommand') || text.includes('SwapRouter.swapCallParameters'))
  ) {
    if (!text.includes('@laotl5342/universal-router/planner')) {
      warnings.push({
        file: relPath,
        kind: 'sdk-encode-in-backend',
        detail: 'Uses @uniswap/universal-router-sdk for UR encoding; SDK 4.x may omit minHopPriceX36',
      })
    }
  }

  if (
    relPath.includes('apps/') &&
    text.includes('CommandParser') &&
    text.includes('@uniswap/universal-router-sdk')
  ) {
    warnings.push({
      file: relPath,
      kind: 'sdk-decode-in-app',
      detail: 'Decodes UR calldata with SDK CommandParser (5-param schema); 6-param txs may parse poorly',
    })
  }
}

console.log('Scanning monorepo for UR encoding issues...\n')

walk(REPO_ROOT)

// packages/universal-router/src/planner.ts must define 6-param + normalize
const plannerSrc = path.join(UR_PKG, 'src/planner.ts')
const plannerText = fs.readFileSync(plannerSrc, 'utf8')
if (!plannerText.includes("'uint256[]'") || !plannerText.includes('normalizeSwapParameters')) {
  issues.push({
    file: 'packages/universal-router/src/planner.ts',
    line: 1,
    kind: 'planner-regression',
    detail: 'src/planner.ts missing uint256[] or normalizeSwapParameters',
  })
}

if (issues.length === 0) {
  console.log('No actionable legacy 5-param encoding issues found.')
} else {
  console.log(`Found ${issues.length} issue(s):\n`)
  for (const item of issues) {
    console.log(`  [${item.kind}] ${item.file}:${item.line}`)
    console.log(`    ${item.detail}\n`)
  }
}

if (warnings.length > 0) {
  console.log(`Warnings (${warnings.length}):\n`)
  for (const w of warnings) {
    console.log(`  [${w.kind}] ${w.file}`)
    console.log(`    ${w.detail}\n`)
  }
}

process.exit(issues.length > 0 ? 1 : 0)
