/**
 * Legacy one-shot: split a monolithic backend poolQueries.ts into v2/v3/v4 *Extended.ts files.
 * After migration, backend poolQueries.ts only re-exports from @laotl5342/subgraph-client — this
 * script **aborts** in that case so it cannot corrupt src/operations.
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..', '..')
const poolPath = path.join(repoRoot, 'backend/src/graphql/queries/poolQueries.ts')
const poolRaw = fs.readFileSync(poolPath, 'utf8')
if (!poolRaw.includes('export const GET_POOL_QUERY')) {
  console.error(
    'extract-backend-pool-queries: backend poolQueries.ts is re-export-only. Edit packages/subgraph-client/src/operations/v*/*Extended.ts instead.',
  )
  process.exit(1)
}
const lines = poolRaw.split(/\r?\n/)

function slice(startLine, endLineInclusive) {
  return lines.slice(startLine - 1, endLineInclusive).join('\n')
}

const v3Header = `/**
 * Pool + V3 position operations for backend. Codegen: uniswap-v3-subgraph schema.
 * Split from backend poolQueries.ts — prefer editing here.
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

`

const v2Header = `/**
 * V2 pair + position operations for backend. Codegen: uniswap-v2-subgraph schema.
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

`

const v4Header = `/**
 * V4 pool + position operations for backend. Codegen: uniswap-v4-subgraph schema.
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

`

const outBase = path.join(repoRoot, 'packages/subgraph-client/src/operations')
fs.mkdirSync(path.join(outBase, 'v2'), { recursive: true })
fs.mkdirSync(path.join(outBase, 'v3'), { recursive: true })
fs.mkdirSync(path.join(outBase, 'v4'), { recursive: true })

// Line ranges from backend/src/graphql/queries/poolQueries.ts (keep in sync if that file moves).
// GET_V2_PAIRS_FOR_PAIR (148–183) sits between V3 blocks in the source file; it belongs in v2 only.
const v3Body = [slice(24, 146), slice(188, 485), slice(1252, 1311), slice(1394, 1462)].join('\n\n')
const v2Body = [slice(494, 567), slice(148, 183), slice(568, 844), slice(1213, 1250), slice(1356, 1392)].join(
  '\n\n'
)
const v4Body = [slice(853, 1208), slice(1313, 1354), slice(1464, 1501)].join('\n\n')

fs.writeFileSync(path.join(outBase, 'v3/poolsExtended.ts'), v3Header + v3Body + '\n')
fs.writeFileSync(path.join(outBase, 'v2/pairsExtended.ts'), v2Header + v2Body + '\n')
fs.writeFileSync(path.join(outBase, 'v4/poolsExtended.ts'), v4Header + v4Body + '\n')

console.log('Wrote v2/pairsExtended.ts, v3/poolsExtended.ts, v4/poolsExtended.ts')
