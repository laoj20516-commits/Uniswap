#!/usr/bin/env node
/**
 * Validates `src/graphql/queries/interface/manifest.json` (v2): every `.graphql` under
 * `uniswapApiRoot` (except `excludeRelative`) must exist under `backendMirrorRoot` with identical text.
 * Also fails if the mirror contains extra `.graphql` files not present in the source tree.
 *
 * Usage: `yarn workspace backend validate-interface-proxied-operations` (repo root)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backendRoot, '..')
const manifestPath = path.join(backendRoot, 'src/graphql/queries/interface/manifest.json')

function normalizeNewlines(s) {
  return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function walkGraphqlRelPaths(dir, baseRel, excludeSet, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = baseRel ? `${baseRel}/${ent.name}` : ent.name
    const relPosix = rel.split(path.sep).join('/')
    if (ent.isDirectory()) {
      walkGraphqlRelPaths(path.join(dir, ent.name), relPosix, excludeSet, out)
    } else if (ent.isFile() && ent.name.endsWith('.graphql')) {
      if (excludeSet.has(relPosix)) continue
      out.push(relPosix)
    }
  }
}

function printDiffHint(a, b) {
  const al = a.length
  const bl = b.length
  console.error(`  lengths: source=${al} mirror=${bl}`)
  let diffAt = 0
  const n = Math.min(al, bl)
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) {
      diffAt = i
      break
    }
  }
  if (al !== bl) {
    console.error(`  first length mismatch at char ${Math.min(al, bl)}`)
  } else {
    console.error(`  first char diff at index ${diffAt}`)
  }
  console.error('  source snippet:', JSON.stringify(a.slice(Math.max(0, diffAt - 40), diffAt + 40)))
  console.error('  mirror snip.:', JSON.stringify(b.slice(Math.max(0, diffAt - 40), diffAt + 40)))
}

function main() {
  if (!fs.existsSync(manifestPath)) {
    console.error('[validate-interface-proxied-operations] missing manifest:', manifestPath)
    process.exit(1)
  }

  let manifest
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  } catch (e) {
    console.error('[validate-interface-proxied-operations] invalid JSON:', e)
    process.exit(1)
  }

  if (manifest.version !== 2) {
    console.error('[validate-interface-proxied-operations] manifest.version must be 2, got:', manifest.version)
    process.exit(1)
  }

  const { uniswapApiRoot, backendMirrorRoot, excludeRelative } = manifest
  if (!uniswapApiRoot || !backendMirrorRoot) {
    console.error('[validate-interface-proxied-operations] manifest requires uniswapApiRoot, backendMirrorRoot')
    process.exit(1)
  }

  const excludeSet = new Set(Array.isArray(excludeRelative) ? excludeRelative : ['schema.graphql'])
  const uniswapAbs = path.join(repoRoot, ...uniswapApiRoot.split('/'))
  const mirrorAbs = path.join(repoRoot, ...backendMirrorRoot.split('/'))

  if (!fs.existsSync(uniswapAbs)) {
    console.error('[validate-interface-proxied-operations] missing uniswap root:', uniswapAbs)
    process.exit(1)
  }
  if (!fs.existsSync(mirrorAbs)) {
    console.error('[validate-interface-proxied-operations] missing mirror root:', mirrorAbs)
    console.error('  run: yarn workspace backend sync:uniswap-data-api-graphql-mirror')
    process.exit(1)
  }

  const sourceRels = []
  walkGraphqlRelPaths(uniswapAbs, '', excludeSet, sourceRels)
  sourceRels.sort()

  const mirrorRels = []
  walkGraphqlRelPaths(mirrorAbs, '', new Set(), mirrorRels)
  mirrorRels.sort()

  let failed = false

  const sourceSet = new Set(sourceRels)
  const mirrorSet = new Set(mirrorRels)

  for (const r of sourceRels) {
    if (!mirrorSet.has(r)) {
      console.error(`[validate-interface-proxied-operations] MISSING in mirror: ${r}`)
      failed = true
    }
  }
  for (const r of mirrorRels) {
    if (!sourceSet.has(r)) {
      console.error(`[validate-interface-proxied-operations] ORPHAN in mirror (not in uniswap tree): ${r}`)
      failed = true
    }
  }

  for (const r of sourceRels) {
    if (!mirrorSet.has(r)) continue
    const srcPath = path.join(uniswapAbs, ...r.split('/'))
    const mirPath = path.join(mirrorAbs, ...r.split('/'))
    const src = normalizeNewlines(fs.readFileSync(srcPath, 'utf8').trimEnd())
    const mir = normalizeNewlines(fs.readFileSync(mirPath, 'utf8').trimEnd())
    if (src !== mir) {
      console.error(`[validate-interface-proxied-operations] MISMATCH: ${r}`)
      printDiffHint(src, mir)
      failed = true
    }
  }

  if (failed) {
    console.error(
      '[validate-interface-proxied-operations] fix: `yarn workspace backend sync:uniswap-data-api-graphql-mirror` then review diff',
    )
    process.exit(1)
  }

  console.log(
    `[validate-interface-proxied-operations] OK — ${sourceRels.length} graphql file(s) mirrored 1:1 (excluded: ${[...excludeSet].join(', ')})`,
  )
}

main()
