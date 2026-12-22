/**
 * Verify local tokenlist.schema.json matches Uniswap/token-lists upstream main.
 *
 *   yarn workspace @laotl5342/token-lists check:upstream-schema-parity
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const localPath = path.join(root, 'src', 'tokenlist.schema.json')
const upstreamUrl =
  'https://raw.githubusercontent.com/Uniswap/token-lists/main/src/tokenlist.schema.json'

function tokenInfoShape(schema) {
  return schema?.definitions?.TokenInfo?.properties ?? null
}

const local = JSON.parse(fs.readFileSync(localPath, 'utf8'))
const res = await fetch(upstreamUrl)
if (!res.ok) {
  console.error(`Failed to fetch upstream schema: ${res.status} ${res.statusText}`)
  process.exit(1)
}
const upstream = await res.json()

const localTokenInfo = tokenInfoShape(local)
const upstreamTokenInfo = tokenInfoShape(upstream)
const fields = ['name', 'symbol', 'decimals', 'address', 'chainId']
let mismatches = 0

for (const field of fields) {
  const a = JSON.stringify(localTokenInfo?.[field] ?? null)
  const b = JSON.stringify(upstreamTokenInfo?.[field] ?? null)
  if (a !== b) {
    mismatches += 1
    console.error(`TokenInfo.${field} mismatch`)
    console.error(`  local:    ${a}`)
    console.error(`  upstream: ${b}`)
  }
}

if (mismatches > 0) {
  console.error(`\n❌ ${mismatches} TokenInfo field(s) differ from Uniswap/token-lists main`)
  process.exit(1)
}

console.log('✅ tokenlist.schema.json TokenInfo fields match Uniswap/token-lists main')
