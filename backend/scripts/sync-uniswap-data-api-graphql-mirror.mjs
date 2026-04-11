#!/usr/bin/env node
/**
 * One-way copy: all `.graphql` under uniswap-data-api into `uniswap-data-api-mirror` (same relative paths).
 * Skips `schema.graphql` (backend schema lives in `schema.ts` / separate pipeline).
 *
 * Run after editing documents under packages/uniswap: `yarn workspace backend sync:uniswap-data-api-graphql-mirror`
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backendRoot, '..')

const UNISWAP_API = path.join(repoRoot, 'packages/uniswap/src/data/graphql/uniswap-data-api')
const MIRROR = path.join(backendRoot, 'src/graphql/queries/interface/uniswap-data-api-mirror')

/** Relative POSIX path from UNISWAP_API; exclude root schema.graphql only */
function isExcluded(relPosix) {
  return relPosix === 'schema.graphql'
}

function walkGraphqlFiles(dir, baseRel, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name)
    const rel = baseRel ? `${baseRel}/${ent.name}` : ent.name
    const relPosix = rel.split(path.sep).join('/')
    if (ent.isDirectory()) {
      walkGraphqlFiles(abs, relPosix, out)
    } else if (ent.isFile() && ent.name.endsWith('.graphql') && !isExcluded(relPosix)) {
      out.push({ abs, relPosix })
    }
  }
}

const files = []
walkGraphqlFiles(UNISWAP_API, '', files)

let n = 0
for (const { abs, relPosix } of files) {
  const dest = path.join(MIRROR, ...relPosix.split('/'))
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(abs, dest)
  n += 1
}

console.log(`[sync-uniswap-data-api-graphql-mirror] copied ${n} file(s) → ${path.relative(repoRoot, MIRROR)}`)
