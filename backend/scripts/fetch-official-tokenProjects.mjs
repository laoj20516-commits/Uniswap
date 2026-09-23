/**
 * Fetch official TokenProjects via interface forwarder (loads repo .env.defaults).
 * Usage: yarn workspace backend exec:fetch-official-tokenProjects
 *   or: cd backend && npx tsx scripts/fetch-official-tokenProjects.mjs
 */
import { config } from 'dotenv'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
config({ path: join(__dirname, '../../.env.defaults') })

const { forwardMirroredInterfaceOperation } = await import(
  '../src/graphql/services/interfaceDataApiForwarder.ts'
)

const CONTRACTS = [
  { chain: 'ETHEREUM', address: null },
  { chain: 'POLYGON', address: null },
  { chain: 'BNB', address: null },
  { chain: 'CELO', address: null },
  { chain: 'AVALANCHE', address: null },
  { chain: 'ETHEREUM', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
  { chain: 'ETHEREUM', address: '0xdac17f958d2ee523a2206206994597c13d831ec7' },
  { chain: 'ETHEREUM', address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599' },
  { chain: 'ETHEREUM', address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' },
]

const result = await forwardMirroredInterfaceOperation({
  documentRelativePath: 'queries.graphql',
  operationName: 'TokenProjects',
  variables: { contracts: CONTRACTS },
})

if (!result.ok) {
  console.error('Forward failed:', result)
  process.exit(1)
}

console.log('HTTP status from gateway:', result.status)
const projects = result.body?.data?.tokenProjects ?? result.body?.tokenProjects
if (!projects) {
  console.error('Unexpected body shape:', JSON.stringify(result.body, null, 2).slice(0, 4000))
  process.exit(1)
}
const out = join(__dirname, '.tmp-official-tokenProjects.json')
writeFileSync(out, JSON.stringify(projects, null, 2))
console.log('Saved', projects?.length, 'projects to', out)

const { writeTokenProjectsFixture, writeTokenProjectsFixtureAlias } = await import(
  './fixtures/tokenProjectsFixtures.shared.mjs'
)
const meta = { source: 'forward:fetch-official-tokenProjects' }
console.log('Fixture:', writeTokenProjectsFixture(projects, meta))
console.log('Alias:  ', writeTokenProjectsFixtureAlias(projects, meta))
