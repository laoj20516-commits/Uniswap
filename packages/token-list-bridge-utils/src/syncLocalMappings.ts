/**
 * Sync local_mappings from a token list (with bridgeInfo).
 *
 * Used by buildList() in providers/index.ts: when L1 token has no bridgeInfo[chainId],
 * it falls back to chainIdToMappingsMap from MappingProviders, which for
 * BNB/AVALANCHE/CELO/UNICHAIN/SONEIUM/MONAD read from local_mappings.
 * So we fill local_mappings from tokenlist so the two sources stay in sync.
 *
 * - syncLocalMappingsFromTokenList(tokenList): write in-memory tokenlist → local_mappings (used by generateTokenList)
 * - Standalone: yarn sync:local-mappings reads output/tokenlist.json and syncs.
 */

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import type { TokenList } from '@laotl5342/token-lists'
import type { MappedTokenData } from './constants/types.js'
import { ChainId } from './constants/chainId.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_MAPPINGS_DIR = resolve(__dirname, 'local_mappings')
const DEFAULT_TOKENLIST_PATH = resolve(__dirname, '../output/tokenlist.json')

/** Same order as l2Chains in index.ts chainify() – sync bridgeInfo to local_mappings for each. Polygon/Arbitrum/Optimism/Base/Celo excluded: use yarn build:polygon-mappings, yarn build:arbitrum-mappings, yarn build:optimism-base-celo-mappings from INPUT_URL. */
const CHAINS_WITH_LOCAL_MAPPINGS: Array<{ chainId: ChainId; filename: string }> = [
  { chainId: ChainId.BNB, filename: 'bnb.json' },
  { chainId: ChainId.AVALANCHE, filename: 'avax.json' },
  { chainId: ChainId.UNICHAIN, filename: 'unichain.json' },
  { chainId: ChainId.SONEIUM, filename: 'soneium.json' },
  { chainId: ChainId.MONAD, filename: 'monad.json' },
]

function getBridgeInfoForChain(
  token: { chainId: number; address: string; decimals?: number; extensions?: unknown },
  chainId: number
): { tokenAddress: string } | undefined {
  const ext = token.extensions as Record<string, unknown> | undefined
  const bridgeInfo = ext?.bridgeInfo as Record<string, { tokenAddress?: string }> | undefined
  if (!bridgeInfo || typeof bridgeInfo !== 'object') return undefined
  const entry = bridgeInfo[String(chainId)]
  return entry?.tokenAddress ? { tokenAddress: entry.tokenAddress } : undefined
}

function buildMappingsFromTokenList(
  tokenList: TokenList,
  chainId: number
): MappedTokenData {
  const out: MappedTokenData = {}
  for (const token of tokenList.tokens) {
    if (token.chainId !== ChainId.MAINNET) continue
    const bridge = getBridgeInfoForChain(token, chainId)
    if (!bridge?.tokenAddress) continue
    const l1Key = token.address.toLowerCase()
    out[l1Key] = {
      childToken: bridge.tokenAddress,
      decimals: token.decimals ?? 18,
    }
  }
  return out
}

function mergeMappings(fromTokenList: MappedTokenData, existing: MappedTokenData): MappedTokenData {
  const merged: MappedTokenData = { ...fromTokenList }
  for (const [l1, data] of Object.entries(existing)) {
    const key = l1.toLowerCase()
    if (!(key in merged)) {
      merged[key] = data
    }
  }
  return merged
}

function sortMappingsKeys(data: MappedTokenData): MappedTokenData {
  const keys = Object.keys(data).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
  const out: MappedTokenData = {}
  for (const k of keys) {
    out[k] = data[k]
  }
  return out
}

/**
 * Write local_mappings from an in-memory TokenList (with bridgeInfo).
 * Called by generateTokenList after writing tokenlist so local_mappings stay in sync.
 */
export function syncLocalMappingsFromTokenList(tokenList: TokenList): void {
  for (const { chainId, filename } of CHAINS_WITH_LOCAL_MAPPINGS) {
    const fromTokenList = buildMappingsFromTokenList(tokenList, chainId)
    const filePath = resolve(LOCAL_MAPPINGS_DIR, filename)
    const existing = loadExistingMappings(filePath)
    const merged = mergeMappings(fromTokenList, existing)
    const sorted = sortMappingsKeys(merged)
    writeFileSync(filePath, JSON.stringify(sorted, null, 2), 'utf-8')
  }
}

function loadExistingMappings(filePath: string): MappedTokenData {
  if (!existsSync(filePath)) return {}
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as MappedTokenData
  } catch {
    return {}
  }
}

function getTokenListPath(): string {
  const env = process.env.TOKENLIST_PATH
  return env ? resolve(process.cwd(), env) : DEFAULT_TOKENLIST_PATH
}

function loadTokenList(path: string): TokenList {
  const raw = JSON.parse(readFileSync(path, 'utf-8')) as TokenList
  if (!raw.tokens || !Array.isArray(raw.tokens)) {
    throw new Error('Invalid token list: missing or invalid tokens array')
  }
  return raw
}

async function main(): Promise<void> {
  console.log('Token list bridge utils – syncing local_mappings from tokenlist\n')

  const tokenListPath = getTokenListPath()
  if (!existsSync(tokenListPath)) {
    console.error('❌ Token list not found:', tokenListPath)
    console.error('   Run generate:tokenlist first or set TOKENLIST_PATH.')
    process.exit(1)
  }

  const tokenList = loadTokenList(tokenListPath)
  const l1Count = tokenList.tokens?.filter((t) => t.chainId === ChainId.MAINNET).length ?? 0
  console.log('   Token list:', tokenListPath)
  console.log('   L1 tokens:', l1Count)
  console.log('')

  let totalAdded = 0
  let totalUpdated = 0

  for (const { chainId, filename } of CHAINS_WITH_LOCAL_MAPPINGS) {
    const fromTokenList = buildMappingsFromTokenList(tokenList, chainId)
    const filePath = resolve(LOCAL_MAPPINGS_DIR, filename)
    const existing = loadExistingMappings(filePath)
    const merged = mergeMappings(fromTokenList, existing)
    const sorted = sortMappingsKeys(merged)

    const added = Object.keys(fromTokenList).filter((k) => !(k in existing)).length
    const updated = Object.keys(fromTokenList).filter((k) => k in existing).length
    totalAdded += added
    totalUpdated += updated

    writeFileSync(filePath, JSON.stringify(sorted, null, 2), 'utf-8')
    console.log('   ', filename, '–', Object.keys(sorted).length, 'entries', `(+${added} from tokenlist)`)
  }

  console.log('')
  console.log('   Total new from tokenlist:', totalAdded)
  console.log('   Total updated from tokenlist:', totalUpdated)
  console.log('\n✅ Done.\n')
}

const isRunDirectly =
  process.argv[1] && resolve(process.argv[1]) === resolve(__filename)
if (isRunDirectly) {
  main()
}
