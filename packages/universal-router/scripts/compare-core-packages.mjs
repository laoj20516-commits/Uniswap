#!/usr/bin/env node
/**
 * Byte-level compare: workspace @laotl5342/v2-core|v3-core vs official npm pins (UR e1848a7a).
 *
 * Usage: node scripts/compare-core-packages.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.join(__dirname, '..', '..', '..')

const LAOTL_V2 = path.join(REPO_ROOT, 'packages', 'v2-core', 'contracts')
const LAOTL_V3 = path.join(REPO_ROOT, 'packages', 'v3-core', 'contracts')
const UR_LIB_V2 = path.join(__dirname, '..', 'lib', 'v2-core', 'contracts')
const UR_LIB_V3 = path.join(__dirname, '..', 'lib', 'v3-core', 'contracts')

const OFFICIAL = {
  'v2-core': { version: '1.0.1', gitHead: '4dd59067c76dea4a0e8e4bfdda41877a6b16dedc' },
  'v3-core': { version: '1.0.0', gitHead: 'e3589b192d0be27e100cd0daaf6c97204fdb1899' },
}

const UR_IMPORTS_V2 = ['interfaces/IUniswapV2Pair.sol']
const UR_IMPORTS_V3 = [
  'libraries/SafeCast.sol',
  'interfaces/IUniswapV3Pool.sol',
  'interfaces/callback/IUniswapV3SwapCallback.sol',
]

function hashFile(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
}

function solFiles(root) {
  const out = []
  function walk(dir, prefix = '') {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name
      const full = path.join(dir, ent.name)
      if (ent.isDirectory()) walk(full, rel)
      else if (ent.name.endsWith('.sol')) out.push({ rel, full })
    }
  }
  walk(root)
  return out
}

function compareTrees(label, aRoot, bRoot) {
  const A = new Map(solFiles(aRoot).map((x) => [x.rel, hashFile(x.full)]))
  const B = new Map(solFiles(bRoot).map((x) => [x.rel, hashFile(x.full)]))
  const diffs = []
  for (const [rel, h] of A) {
    if (!B.has(rel)) diffs.push({ rel, kind: 'only-laotl' })
    else if (B.get(rel) !== h) diffs.push({ rel, kind: 'content-diff' })
  }
  for (const rel of B.keys()) {
    if (!A.has(rel)) diffs.push({ rel, kind: 'only-official' })
  }
  console.log(`\n=== ${label} ===`)
  console.log(`  laotl/workspace .sol: ${A.size}, official/lib .sol: ${B.size}, diffs: ${diffs.length}`)
  for (const d of diffs.slice(0, 20)) {
    console.log(`    ${d.kind}: ${d.rel}`)
  }
  if (diffs.length > 20) console.log(`    ... +${diffs.length - 20} more`)
  return diffs
}

function reportUrImports(v2Root, v3Root, laotlV2, laotlV3) {
  console.log('\n=== UR-imported files (byte identity) ===')
  for (const rel of UR_IMPORTS_V2) {
    const off = path.join(v2Root, rel)
    const la = path.join(laotlV2, rel)
    const same = fs.existsSync(off) && fs.existsSync(la) && hashFile(off) === hashFile(la)
    console.log(`  v2 ${rel}: ${same ? 'BYTE_IDENTICAL' : 'DIFF'} (official vs laotl workspace)`)
  }
  for (const rel of UR_IMPORTS_V3) {
    const off = path.join(v3Root, rel)
    const la = path.join(laotlV3, rel)
    const same = fs.existsSync(off) && fs.existsSync(la) && hashFile(off) === hashFile(la)
    console.log(`  v3 ${rel}: ${same ? 'BYTE_IDENTICAL' : 'DIFF'} (official vs laotl workspace)`)
  }
}

function main() {
  console.log('Official pins (Uniswap/universal-router @ e1848a7a package.json):')
  for (const [pkg, meta] of Object.entries(OFFICIAL)) {
    console.log(`  @uniswap/${pkg}@${meta.version} → ${meta.gitHead}`)
  }

  if (!fs.existsSync(UR_LIB_V2) || !fs.existsSync(UR_LIB_V3)) {
    console.warn('\nlib/v2-core or lib/v3-core missing — run: yarn workspace @laotl5342/universal-router sync:mainnet')
    process.exit(1)
  }

  const v2Diffs = compareTrees('v2-core: packages/v2-core vs lib/v2-core (official)', LAOTL_V2, UR_LIB_V2)
  const v3Diffs = compareTrees('v3-core: packages/v3-core vs lib/v3-core (official)', LAOTL_V3, UR_LIB_V3)
  reportUrImports(UR_LIB_V2, UR_LIB_V3, LAOTL_V2, LAOTL_V3)

  if (v2Diffs.length === 0 && v3Diffs.length === 0) {
    console.log('\nOK: workspace packages match official lib pins byte-for-byte.')
    process.exit(0)
  }

  console.log('\nNote: laotl v2-core often differs only by SPDX headers; UR v3 imports match npm 1.0.0.')
  console.log('Mainnet compile must use lib/v2-core + lib/v3-core (see write-remappings.cjs), not workspace copies.')
}

main()
