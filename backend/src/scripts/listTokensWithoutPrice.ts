/**
 * Script to list tokens that have no valid price in local data sources.
 *
 * Scans unifiedDataSource.json and localTokens.json (same merge order as
 * localDataService.getLocalTokens), and outputs tokens where:
 * - price is missing (undefined/null), or
 * - price is 0 or negative (treated as "no price" by tokenMarketService).
 *
 * Usage:
 *   yarn list:tokens-without-price              # human-readable summary + table
 *   yarn list:tokens-without-price --json      # JSON array for piping to addMissingTokenPrices etc.
 *   yarn list:tokens-without-price --save      # write list to server/src/web/missingPriceTokens.json
 *   yarn list:tokens-without-price --save --output=myfile.json  # custom filename under web/
 *   yarn list:tokens-without-price --chain=10  # filter by chainId (e.g. OPTIMISM)
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const UNIFIED_DATA_SOURCE_PATH = path.join(WEB_DATA_DIR, 'unifiedDataSource.json')
const LOCAL_TOKENS_PATH = path.join(WEB_DATA_DIR, 'localTokens.json')

const CHAIN_NAMES: Record<number, string> = {
  1: 'ETHEREUM',
  5: 'GOERLI',
  10: 'OPTIMISM',
  137: 'POLYGON',
  42161: 'ARBITRUM',
  8453: 'BASE',
  56: 'BNB',
  43114: 'AVALANCHE',
  42220: 'CELO',
  81457: 'BLAST',
  7777777: 'ZORA',
  324: 'ZKSYNC',
  130: 'UNICHAIN',
  1946: 'SONEIUM',
  480: 'WORLDCHAIN',
}

interface TokenRecord {
  chainId?: number
  chain?: string
  address?: string
  id?: string
  symbol?: string
  name?: string
  price?: number
  market?: { price?: { value?: number } }
}

function getPriceValue(token: TokenRecord): number | null | undefined {
  const marketVal = token.market?.price?.value
  if (marketVal !== null && marketVal !== undefined && typeof marketVal === 'number') {
    return marketVal
  }
  if (token.price !== null && token.price !== undefined && typeof token.price === 'number') {
    return token.price
  }
  return undefined
}

function hasValidPrice(token: TokenRecord): boolean {
  const p = getPriceValue(token)
  return p != null && typeof p === 'number' && p > 0 && isFinite(p)
}

function loadMergedTokens(): TokenRecord[] {
  const tokenMap = new Map<string, TokenRecord>()

  // 1. unifiedDataSource.json (same priority as localDataService)
  if (fs.existsSync(UNIFIED_DATA_SOURCE_PATH)) {
    const raw = fs.readFileSync(UNIFIED_DATA_SOURCE_PATH, 'utf-8')
    const data = JSON.parse(raw) as { tokens?: TokenRecord[] }
    const tokens = Array.isArray(data?.tokens) ? data.tokens : []
    for (const t of tokens) {
      const chainId = t.chainId ?? (t.chain ? chainNameToId(t.chain) : null)
      const addr = t.address?.toLowerCase()
      if (chainId != null && addr) {
        const key = `${chainId}:${addr}`
        if (!tokenMap.has(key)) tokenMap.set(key, t)
      }
    }
  }

  // 2. localTokens.json (fill in tokens not in unified)
  if (fs.existsSync(LOCAL_TOKENS_PATH)) {
    const raw = fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
    const data = JSON.parse(raw)
    const tokens = Array.isArray(data) ? data : (data?.tokens ?? [])
    for (const t of tokens) {
      const chainId = t.chainId ?? (t.chain ? chainNameToId(t.chain) : null)
      const addr = t.address?.toLowerCase()
      if (chainId != null && addr) {
        const key = `${chainId}:${addr}`
        if (!tokenMap.has(key)) tokenMap.set(key, t)
      }
    }
  }

  return Array.from(tokenMap.values())
}

function chainNameToId(name: string): number | null {
  const entry = Object.entries(CHAIN_NAMES).find(([, n]) => n === name.toUpperCase())
  return entry ? parseInt(entry[0], 10) : null
}

const DEFAULT_SAVE_FILENAME = 'missingPriceTokens.json'

function buildOutputList(filtered: TokenRecord[]) {
  return filtered.map((t) => {
    const chainId = t.chainId ?? (t.chain ? chainNameToId(t.chain) : null)
    const chain = t.chain ?? (chainId != null ? CHAIN_NAMES[chainId] : undefined)
    return {
      chain: chain ?? `CHAIN_${chainId}`,
      chainId: chainId ?? 0,
      address: (t.address ?? '').toLowerCase(),
      symbol: t.symbol ?? '',
      name: t.name ?? '',
    }
  })
}

function main() {
  const args = process.argv.slice(2)
  const jsonOnly = args.includes('--json')
  const save = args.includes('--save')
  const outputArg = args.find((a) => a.startsWith('--output='))
  const saveFilename = outputArg ? outputArg.replace('--output=', '').trim() || DEFAULT_SAVE_FILENAME : DEFAULT_SAVE_FILENAME
  const chainArg = args.find((a) => a.startsWith('--chain='))
  const chainFilter = chainArg ? parseInt(chainArg.replace('--chain=', ''), 10) : null

  const allTokens = loadMergedTokens()
  const withoutPrice = allTokens.filter((t) => !hasValidPrice(t))

  let filtered = withoutPrice
  if (chainFilter != null && !Number.isNaN(chainFilter)) {
    filtered = withoutPrice.filter((t) => {
      const cid = t.chainId ?? (t.chain ? chainNameToId(t.chain) : null)
      return cid === chainFilter
    })
  }

  const byChain = new Map<number, typeof filtered>()
  for (const t of filtered) {
    const cid = t.chainId ?? (t.chain ? chainNameToId(t.chain) : null)
    if (cid == null) continue
    if (!byChain.has(cid)) byChain.set(cid, [])
    byChain.get(cid)!.push(t)
  }

  const out = buildOutputList(filtered)

  if (save) {
    const filePath = path.join(WEB_DATA_DIR, saveFilename.endsWith('.json') ? saveFilename : `${saveFilename}.json`)
    const payload = {
      generatedAt: new Date().toISOString(),
      totalCount: out.length,
      tokens: out,
    }
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8')
    console.log(`Written ${out.length} tokens without price to ${filePath}`)
    if (!jsonOnly) return
  }

  if (jsonOnly) {
    const toPrint = save ? { generatedAt: new Date().toISOString(), totalCount: out.length, tokens: out } : out
    console.log(JSON.stringify(toPrint, null, 2))
    return
  }

  // Human-readable output
  console.log('Tokens without valid price in local data (unifiedDataSource + localTokens)\n')
  console.log(`Total tokens in data: ${allTokens.length}`)
  console.log(`Without valid price: ${withoutPrice.length}`)
  if (chainFilter != null) {
    console.log(`Filtered by chainId ${chainFilter}: ${filtered.length}`)
  }
  console.log('')

  const sortedChains = Array.from(byChain.keys()).sort((a, b) => a - b)
  for (const chainId of sortedChains) {
    const tokens = byChain.get(chainId)!
    const chainName = CHAIN_NAMES[chainId] ?? `CHAIN_${chainId}`
    console.log(`--- ${chainName} (chainId: ${chainId}) — ${tokens.length} tokens ---`)
    for (const t of tokens.slice(0, 50)) {
      const addr = (t.address ?? '').toLowerCase()
      const symbol = t.symbol ?? 'N/A'
      const name = (t.name ?? 'N/A').slice(0, 30)
      const priceVal = getPriceValue(t)
      const priceStr = priceVal === undefined || priceVal === null ? 'missing' : String(priceVal)
      console.log(`  ${chainId}:${addr}  ${symbol.padEnd(12)}  ${name.padEnd(32)}  price: ${priceStr}`)
    }
    if (tokens.length > 50) {
      console.log(`  ... and ${tokens.length - 50} more`)
    }
    console.log('')
  }

  console.log('To save list to server/src/web/missingPriceTokens.json:')
  console.log('  yarn list:tokens-without-price --save')
  console.log('To output JSON for use with addMissingTokenPrices:')
  console.log('  yarn list:tokens-without-price --json')
  console.log('To filter by chain (e.g. OPTIMISM 10):')
  console.log('  yarn list:tokens-without-price --chain=10')
}

main()
