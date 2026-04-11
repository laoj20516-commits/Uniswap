/**
 * Build local_mappings/polygon.json from Polygon API token list (INPUT_URL or POLYGON_MAPPED_LIST_PATH).
 * Keeps local_mappings in sync with mapped.polygon-api.json (Polygon native API shape).
 *
 * Run: yarn build:polygon-mappings
 * Optional: POLYGON_MAPPED_LIST_PATH=/path/to/mapped.polygon-api.json (default: INPUT_URL/.../mapped.polygon-api.json)
 */

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import type {
  MappedTokenData,
  PolygonTokenListResponse,
  PolygonWrappedToken,
} from './constants/types.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const POS_BRIDGE_TAG = 'pos'

const DEFAULT_POLYGON_LIST_PATH = resolve(
  __dirname,
  '../INPUT_URL/api-polygon-tokens.polygon.technology/tokenlists/mapped.polygon-api.json'
)
const LOCAL_POLYGON_OUTPUT = resolve(__dirname, 'local_mappings/polygon.json')

function buildPolygonMappingsFromResponse(
  data: PolygonTokenListResponse
): MappedTokenData {
  const tokens: MappedTokenData = {}
  for (const token of data.tokens) {
    const posToken = token.wrappedTokens?.find((w: PolygonWrappedToken) =>
      w.tags?.includes(POS_BRIDGE_TAG)
    )
    if (!posToken?.wrappedTokenAddress) continue
    const l1Key = token.originTokenAddress?.toLowerCase()
    if (!l1Key) continue
    tokens[l1Key] = {
      childToken: posToken.wrappedTokenAddress,
      decimals: token.decimals ?? 18,
    }
  }
  const keys = Object.keys(tokens).sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase())
  )
  const sorted: MappedTokenData = {}
  for (const k of keys) {
    sorted[k] = tokens[k]
  }
  return sorted
}

function main(): void {
  const inputPath =
    process.env.POLYGON_MAPPED_LIST_PATH || DEFAULT_POLYGON_LIST_PATH
  if (!existsSync(inputPath)) {
    console.error(
      'Polygon mapped list not found:',
      inputPath,
      '\nSet POLYGON_MAPPED_LIST_PATH or run yarn normalize:polygon-tokenlist, then place mapped.polygon-api.json under INPUT_URL/.../tokenlists/'
    )
    process.exit(1)
  }
  const raw = JSON.parse(readFileSync(inputPath, 'utf-8')) as PolygonTokenListResponse
  if (!raw.tokens || !Array.isArray(raw.tokens)) {
    console.error('Invalid Polygon token list: missing tokens array')
    process.exit(1)
  }
  const mappings = buildPolygonMappingsFromResponse(raw)
  writeFileSync(LOCAL_POLYGON_OUTPUT, JSON.stringify(mappings, null, 2), 'utf-8')
  console.log(
    'build:polygon-mappings:',
    Object.keys(mappings).length,
    'entries ->',
    LOCAL_POLYGON_OUTPUT
  )
}

main()
