/**
 * Generate DEFAULT_SUPPORTED_TOKENS for FOR (Fiat On-Ramp) API
 *
 * Reads tokenlist.json or tokenlist-with-bridgeinfo.json, filters by supported
 * chains and symbols, and outputs TypeScript/JSON for forService.ts.
 *
 * FOR API chain names (cryptoCurrencyChain): use "Arbitrum One" etc., not chainInfo label.
 *
 * Usage:
 *   tsx src/scripts/generateForSupportedTokens.ts
 *   INPUT_PATH=./web/tokenlist.json tsx src/scripts/generateForSupportedTokens.ts
 *   yarn generate:for-supported-tokens
 *
 * Env:
 *   INPUT_PATH - Token list path (default: server/src/web/tokenlist.json)
 *   OUTPUT_TS   - Output TS path (default: server/src/routes/for/services/forSupportedTokens.generated.ts)
 *   OUTPUT_JSON - Output JSON path (optional, for inspection)
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// ---------------------------------------------------------------------------
// FOR API chain names (cryptoCurrencyChain) - use FOR/MoonPay convention
// Different from chainInfo label (e.g. "Arbitrum One" vs "Arbitrum")
// ---------------------------------------------------------------------------
const CHAIN_ID_TO_CRYPTO_CURRENCY_CHAIN: Record<number, string> = {
  1: 'Ethereum',
  10: 'Optimism',
  56: 'BNB Chain',
  137: 'Polygon',
  8453: 'Base',
  42161: 'Arbitrum One',
  42220: 'Celo',
  43114: 'Avalanche',
  130: 'Unichain',
  1868: 'Soneium',
}

// Chains to include in FOR supported tokens
const SUPPORTED_CHAINS: number[] = [1, 10, 56, 137, 8453, 42161, 42220, 43114]

// Token symbols to include (ERC20 + native)
// Native symbols: ETH, POL, BNB, AVAX, CELO - added per chain
const SUPPORTED_ERC20_SYMBOLS = ['ETH', 'USDC', 'USDT', 'WBTC', 'DAI', 'WETH', 'WPOL', 'WBNB', 'WAVAX']

// Native token symbol per chain (when different from ETH)
const NATIVE_SYMBOL_BY_CHAIN: Partial<Record<number, string>> = {
  1: 'ETH',
  10: 'ETH',
  56: 'BNB',
  137: 'POL',
  8453: 'ETH',
  42161: 'ETH',
  42220: 'CELO',
  43114: 'AVAX',
  130: 'ETH',
  1868: 'ETH',
}

const NATIVE_ADDRESS_FOR_FOR_API = '0x0000000000000000000000000000000000000000'

interface TokenListToken {
  chainId: number
  address: string
  name: string
  symbol: string
  decimals?: number
  extensions?: { bridgeInfo?: Record<string, { tokenAddress: string }> }
}

interface TokenList {
  name?: string
  tokens?: TokenListToken[]
}

interface ForSupportedToken {
  cryptoCurrencyCode: string
  displayName: string
  address: string
  cryptoCurrencyChain: string
  chainId: string
  symbol: string
}

function isNativeToken(token: TokenListToken): boolean {
  const addr = (token.address ?? '').toLowerCase()
  return (
    addr === '0x0000000000000000000000000000000000000000' ||
    addr === DEFAULT_NATIVE_ADDRESS.toLowerCase() ||
    addr === '0x0000000000000000000000000000000000001010' // Polygon POL
  )
}

function loadTokenList(inputPath: string): TokenList {
  const raw = fs.readFileSync(inputPath, 'utf-8')
  return JSON.parse(raw) as TokenList
}

function generateSupportedTokens(tokenList: TokenList): ForSupportedToken[] {
  const tokens = tokenList.tokens ?? []
  const result: ForSupportedToken[] = []
  const seen = new Set<string>() // `${chainId}:${symbol}:${address}`

  const addToken = (t: ForSupportedToken) => {
    const key = `${t.chainId}:${t.symbol}:${t.address.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    result.push(t)
  }

  // 1. Add native tokens for each supported chain
  for (const chainId of SUPPORTED_CHAINS) {
    const chainName = CHAIN_ID_TO_CRYPTO_CURRENCY_CHAIN[chainId]
    const nativeSymbol = NATIVE_SYMBOL_BY_CHAIN[chainId] ?? 'ETH'
    if (!chainName) continue

    addToken({
      cryptoCurrencyCode: nativeSymbol,
      displayName: nativeSymbol === 'ETH' ? 'Ethereum' : nativeSymbol === 'POL' ? 'Polygon Ecosystem Token' : nativeSymbol === 'BNB' ? 'BNB' : nativeSymbol === 'AVAX' ? 'Avalanche' : nativeSymbol === 'CELO' ? 'Celo' : nativeSymbol,
      address: NATIVE_ADDRESS_FOR_FOR_API,
      cryptoCurrencyChain: chainName,
      chainId: String(chainId),
      symbol: nativeSymbol,
    })
  }

  // 2. Add ERC20 tokens from token list
  const symbolsSet = new Set(SUPPORTED_ERC20_SYMBOLS.map((s) => s.toUpperCase()))
  for (const token of tokens) {
    const chainId = typeof token.chainId === 'number' ? token.chainId : parseInt(String(token.chainId), 10)
    if (!SUPPORTED_CHAINS.includes(chainId)) continue

    const symbol = (token.symbol ?? '').trim().toUpperCase()
    if (!symbolsSet.has(symbol)) continue

    const chainName = CHAIN_ID_TO_CRYPTO_CURRENCY_CHAIN[chainId]
    if (!chainName) continue

    // Skip native-like entries (we already added them)
    if (isNativeToken(token)) continue

    addToken({
      cryptoCurrencyCode: symbol,
      displayName: (token.name ?? symbol).trim(),
      address: (token.address ?? '').toLowerCase(),
      cryptoCurrencyChain: chainName,
      chainId: String(chainId),
      symbol: symbol,
    })
  }

  // Sort: by chainId, then by symbol
  result.sort((a, b) => {
    const cA = parseInt(a.chainId, 10)
    const cB = parseInt(b.chainId, 10)
    if (cA !== cB) return cA - cB
    return a.symbol.localeCompare(b.symbol)
  })

  return result
}

function writeTypeScript(outputPath: string, tokens: ForSupportedToken[]): void {
  const lines = [
    '// AUTO-GENERATED by generateForSupportedTokens.ts - do not edit manually',
    '// Run: yarn generate:for-supported-tokens',
    '',
    'export const DEFAULT_SUPPORTED_TOKENS = [',
    ...tokens.map(
      (t) =>
        `  { cryptoCurrencyCode: '${t.cryptoCurrencyCode}', displayName: '${t.displayName.replace(/'/g, "\\'")}', address: '${t.address}', cryptoCurrencyChain: '${t.cryptoCurrencyChain}', chainId: '${t.chainId}', symbol: '${t.symbol}' },`
    ),
    '] as const',
    '',
    'export type ForSupportedToken = (typeof DEFAULT_SUPPORTED_TOKENS)[number]',
  ]
  fs.writeFileSync(outputPath, lines.join('\n'), 'utf-8')
}

function writeJson(outputPath: string, tokens: ForSupportedToken[]): void {
  fs.writeFileSync(outputPath, JSON.stringify(tokens, null, 2), 'utf-8')
}

async function main(): Promise<void> {
  const serverSrc = path.resolve(__dirname, '..')
  const webDir = path.join(serverSrc, 'web')
  const forServicesDir = path.join(serverSrc, 'routes', 'for', 'services')

  const inputPath =
    process.env.INPUT_PATH || path.join(webDir, 'tokenlist.json')
  const outputTs = process.env.OUTPUT_TS || path.join(forServicesDir, 'forSupportedTokens.generated.ts')
  const outputJson = process.env.OUTPUT_JSON

  console.log('generateForSupportedTokens')
  console.log('  Input:', inputPath)
  console.log('  Output TS:', outputTs)
  if (outputJson) console.log('  Output JSON:', outputJson)

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Token list not found: ${inputPath}`)
  }

  const tokenList = loadTokenList(inputPath)
  const tokens = generateSupportedTokens(tokenList)

  const outputTsDir = path.dirname(outputTs)
  if (!fs.existsSync(outputTsDir)) {
    fs.mkdirSync(outputTsDir, { recursive: true })
  }

  writeTypeScript(outputTs, tokens)
  console.log('  Generated', tokens.length, 'tokens')

  if (outputJson) {
    const jsonDir = path.dirname(outputJson)
    if (!fs.existsSync(jsonDir)) fs.mkdirSync(jsonDir, { recursive: true })
    writeJson(outputJson, tokens)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
