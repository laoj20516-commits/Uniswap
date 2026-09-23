/**
 * Fast audit: count token chainIds in local JSON that lack CHAIN_ID_TO_CHAIN mapping.
 * Pure Node (no tsx) — avoids hanging on full backend bootstrap.
 *
 * Usage: node scripts/audit-unknown-chain-ids.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const chainAddressesPath = path.join(__dirname, '../src/constants/chainAddresses.ts')
const webDir = path.join(__dirname, '../src/web')

function loadKnownChainIds() {
  const src = fs.readFileSync(chainAddressesPath, 'utf8')
  const known = new Set()
  for (const m of src.matchAll(/^\s*(\d+):\s*ChainEnum\./gm)) {
    known.add(Number(m[1]))
  }
  for (const m of src.matchAll(/^\s*\[ChainId\._(\d+)\]:/gm)) {
    known.add(Number(m[1]))
  }
  for (const m of src.matchAll(/^\s*\[(\d+)\]:/gm)) {
    const line = src.slice(m.index, m.index + 80)
    if (line.includes('ChainEnum') || line.includes('chainId:')) {
      known.add(Number(m[1]))
    }
  }
  return known
}

function bump(counts, id) {
  counts.set(id, (counts.get(id) ?? 0) + 1)
}

function walkTopLevelTokens(data, counts) {
  if (!data || typeof data !== 'object') return
  if (Array.isArray(data)) {
    for (const x of data) walkTopLevelTokens(x, counts)
    return
  }
  if (data.chainId != null) {
    const n = Number(data.chainId)
    if (Number.isFinite(n)) bump(counts, n)
  }
}

const known = loadKnownChainIds()
const counts = new Map()

for (const file of ['unifiedDataSource.json', 'localTokens.json', 'tokenlist.json']) {
  const p = path.join(webDir, file)
  if (!fs.existsSync(p)) continue
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'))
  if (file === 'unifiedDataSource.json') {
    walkTopLevelTokens(raw.tokens, counts)
  } else if (file === 'tokenlist.json') {
    walkTopLevelTokens(raw.tokens ?? raw, counts)
  } else {
    walkTopLevelTokens(Array.isArray(raw) ? raw : raw.tokens ?? raw, counts)
  }
}

const unknown = [...counts.entries()].filter(([id]) => !known.has(id))
const totalUnknown = unknown.reduce((s, [, c]) => s + c, 0)

console.log(`known CHAIN_ID_TO_CHAIN keys: ${known.size}`)
console.log(`unknownChainId total (top-level tokens): ${totalUnknown}`)
if (unknown.length > 0) {
  console.log('top unknown:', unknown.sort((a, b) => b[1] - a[1]).slice(0, 25))
} else {
  console.log('All top-level token chainIds are mapped.')
}
