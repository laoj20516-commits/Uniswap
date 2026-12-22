/**
 * Build local_mappings/optimism.json, base.json, celo.json from Superchain token list
 * (INPUT_URL/ethereum-optimism.github.io/optimism.tokenlist.json or OPTIMISM_TOKENLIST_PATH).
 * Uses opTokenId to link L1 (chainId 1) tokens to L2 addresses on Optimism (10), Base (8453), Celo (42220).
 *
 * Run: yarn build:optimism-base-celo-mappings
 */

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import type { MappedTokenData } from './constants/types.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const CHAIN_ID = {
  MAINNET: 1,
  OPTIMISM: 10,
  BASE: 8453,
  CELO: 42220,
} as const

const DEFAULT_INPUT_PATH = resolve(
  __dirname,
  '../INPUT_URL/ethereum-optimism.github.io/optimism.tokenlist.json'
)
const LOCAL_MAPPINGS_DIR = resolve(__dirname, 'local_mappings')

interface SuperchainToken {
  chainId: number
  address: string
  decimals?: number
  extensions?: { opTokenId?: string }
}

interface SuperchainTokenList {
  tokens?: SuperchainToken[]
}

function buildMappingsForChain(
  data: SuperchainTokenList,
  l2ChainId: number
): MappedTokenData {
  const opTokenIdToL2: Record<string, { address: string; decimals: number }> = {}
  for (const t of data.tokens ?? []) {
    if (t.chainId !== l2ChainId || !t.extensions?.opTokenId) continue
    const id = t.extensions.opTokenId
    if (!opTokenIdToL2[id]) {
      opTokenIdToL2[id] = {
        address: t.address,
        decimals: t.decimals ?? 18,
      }
    }
  }
  const tokens: MappedTokenData = {}
  for (const t of data.tokens ?? []) {
    if (t.chainId !== CHAIN_ID.MAINNET || !t.extensions?.opTokenId) continue
    const id = t.extensions.opTokenId
    const l2 = opTokenIdToL2[id]
    if (!l2) continue
    const l1Key = t.address.toLowerCase()
    tokens[l1Key] = {
      childToken: l2.address,
      decimals: l2.decimals,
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
    process.env.OPTIMISM_TOKENLIST_PATH || DEFAULT_INPUT_PATH
  if (!existsSync(inputPath)) {
    console.error(
      'Superchain token list not found:',
      inputPath,
      '\nSet OPTIMISM_TOKENLIST_PATH or place file at INPUT_URL/ethereum-optimism.github.io/optimism.tokenlist.json'
    )
    process.exit(1)
  }
  const raw = JSON.parse(readFileSync(inputPath, 'utf-8')) as SuperchainTokenList
  if (!raw.tokens || !Array.isArray(raw.tokens)) {
    console.error('Invalid token list: missing tokens array')
    process.exit(1)
  }

  const optimism = buildMappingsForChain(raw, CHAIN_ID.OPTIMISM)
  const base = buildMappingsForChain(raw, CHAIN_ID.BASE)
  const celo = buildMappingsForChain(raw, CHAIN_ID.CELO)

  writeFileSync(
    resolve(LOCAL_MAPPINGS_DIR, 'optimism.json'),
    JSON.stringify(optimism, null, 2),
    'utf-8'
  )
  writeFileSync(
    resolve(LOCAL_MAPPINGS_DIR, 'base.json'),
    JSON.stringify(base, null, 2),
    'utf-8'
  )
  writeFileSync(
    resolve(LOCAL_MAPPINGS_DIR, 'celo.json'),
    JSON.stringify(celo, null, 2),
    'utf-8'
  )

  console.log(
    'build:optimism-base-celo-mappings:',
    Object.keys(optimism).length,
    'Optimism,',
    Object.keys(base).length,
    'Base,',
    Object.keys(celo).length,
    'Celo ->',
    LOCAL_MAPPINGS_DIR
  )
}

main()
