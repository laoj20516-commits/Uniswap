/**
 * Build local_mappings/arbitrum.json from an arbed token list (INPUT_URL or ARBITRUM_TOKENLIST_PATH / URL).
 * Uses tokens with chainId 42161 and extensions.bridgeInfo["1"].tokenAddress (L1) → token.address (L2).
 * No mainnet RPC needed when using a pre-built list.
 *
 * Run: yarn build:arbitrum-mappings
 * Optional: ARBITRUM_TOKENLIST_PATH = path or URL (default: tokenlist.arbitrum.io arbed_uniswap_labs.json)
 */

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import axios from 'axios'
import type { MappedTokenData } from './constants/types.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const CHAIN_ID_ARBITRUM_ONE = 42161
const CHAIN_ID_MAINNET = 1

const DEFAULT_ARBITRUM_LIST_URL =
  'https://tokenlist.arbitrum.io/ArbTokenLists/arbed_uniswap_labs.json'
const DEFAULT_LOCAL_PATH = resolve(
  __dirname,
  '../INPUT_URL/tokenlist.arbitrum.io/ArbTokenLists/arbed_uniswap_labs.json'
)
const LOCAL_MAPPINGS_ARBITRUM = resolve(__dirname, 'local_mappings/arbitrum.json')

interface ArbedToken {
  chainId: number
  address: string
  decimals?: number
  extensions?: {
    bridgeInfo?: Record<string, { tokenAddress?: string }>
  }
}

interface ArbedTokenList {
  tokens?: ArbedToken[]
}

function buildMappingsFromArbedList(data: ArbedTokenList): MappedTokenData {
  const tokens: MappedTokenData = {}
  for (const token of data.tokens ?? []) {
    if (token.chainId !== CHAIN_ID_ARBITRUM_ONE) continue
    const bridge = token.extensions?.bridgeInfo?.[String(CHAIN_ID_MAINNET)]
    const l1Address = bridge?.tokenAddress
    if (!l1Address) continue
    const l1Key = l1Address.toLowerCase()
    tokens[l1Key] = {
      childToken: token.address,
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

async function loadInput(pathOrUrl: string): Promise<ArbedTokenList> {
  const isUrl = /^https?:\/\//i.test(pathOrUrl)
  if (isUrl) {
    const res = await axios.get<ArbedTokenList>(pathOrUrl)
    return res.data
  }
  if (!existsSync(pathOrUrl)) {
    throw new Error(`Arbitrum token list not found: ${pathOrUrl}`)
  }
  return JSON.parse(readFileSync(pathOrUrl, 'utf-8')) as ArbedTokenList
}

async function main(): Promise<void> {
  const pathOrUrl =
    process.env.ARBITRUM_TOKENLIST_PATH ||
    (existsSync(DEFAULT_LOCAL_PATH) ? DEFAULT_LOCAL_PATH : DEFAULT_ARBITRUM_LIST_URL)

  let data: ArbedTokenList
  try {
    data = await loadInput(pathOrUrl)
  } catch (e) {
    console.error(
      'Arbitrum token list failed:',
      pathOrUrl,
      '\nSet ARBITRUM_TOKENLIST_PATH to a local path or URL (e.g. tokenlist.arbitrum.io/ArbTokenLists/arbed_uniswap_labs.json).'
    )
    if (e instanceof Error) console.error(e.message)
    process.exit(1)
  }

  if (!data.tokens || !Array.isArray(data.tokens)) {
    console.error('Invalid arbed token list: missing tokens array')
    process.exit(1)
  }

  const mappings = buildMappingsFromArbedList(data)
  writeFileSync(
    LOCAL_MAPPINGS_ARBITRUM,
    JSON.stringify(mappings, null, 2),
    'utf-8'
  )
  console.log(
    'build:arbitrum-mappings:',
    Object.keys(mappings).length,
    'entries ->',
    LOCAL_MAPPINGS_ARBITRUM
  )
}

main()
