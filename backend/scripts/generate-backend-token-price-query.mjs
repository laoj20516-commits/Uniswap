#!/usr/bin/env node
/**
 * Emit `src/graphql/services/tokenPriceQuery.official.ts` from the mirrored
 * `uniswap-data-api-mirror/web/tokenCharts.graphql` (full document; multi-operation).
 * Upstream HTTP requests must send `operationName: 'TokenPrice'`.
 *
 * Usage: `yarn workspace backend generate-backend-token-price-query` (repo root)
 * Requires mirror: `yarn workspace backend sync:uniswap-data-api-graphql-mirror`
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backendRoot, '..')
const graphqlPath = path.join(
  backendRoot,
  'src/graphql/queries/interface/uniswap-data-api-mirror/web/tokenCharts.graphql',
)
const tsPath = path.join(backendRoot, 'src/graphql/services/tokenPriceQuery.official.ts')

if (!fs.existsSync(graphqlPath)) {
  console.error('[generate-backend-token-price-query] missing:', graphqlPath)
  console.error('  run: yarn workspace backend sync:uniswap-data-api-graphql-mirror')
  process.exit(1)
}

const content = fs.readFileSync(graphqlPath, 'utf8').trimEnd()

function extractTokenPriceOnlyDocument(full) {
  const marker = '\nquery TokenHistoricalVolumes'
  const idx = full.indexOf(marker)
  if (idx < 0) {
    throw new Error(
      '[generate-backend-token-price-query] could not find TokenHistoricalVolumes in mirror',
    )
  }
  return full.slice(0, idx).trimEnd()
}

const tokenPriceOnly = extractTokenPriceOnlyDocument(content)

const out = `/**
 * AUTO-GENERATED — do not edit by hand.
 * Source: backend/src/graphql/queries/interface/uniswap-data-api-mirror/web/tokenCharts.graphql
 * Regenerate: \`yarn workspace backend generate-backend-token-price-query\`
 * Mirror sync: \`yarn workspace backend sync:uniswap-data-api-graphql-mirror\`
 * Validate all mirrors: \`yarn workspace backend validate-interface-proxied-operations\`
 */
export const OFFICIAL_TOKEN_CHARTS_GRAPHQL: string = ${JSON.stringify(content)}
/** TokenPrice operation + fragments only — use for upstream HTTP (smaller body than full multi-operation doc). */
export const OFFICIAL_TOKEN_PRICE_GRAPHQL: string = ${JSON.stringify(tokenPriceOnly)}
export const OFFICIAL_TOKEN_PRICE_OPERATION_NAME = 'TokenPrice' as const
`

fs.writeFileSync(tsPath, out, 'utf8')
console.log(`[generate-backend-token-price-query] wrote ${path.relative(repoRoot, tsPath)}`)
