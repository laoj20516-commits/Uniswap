/**
 * Script to update token prices and market data in stablecoins.json
 *
 * Price sources (in order): DeFiLlama (primary, no rate limit) > CoinGecko
 * - Known stablecoins: use 1.0 USD (pegged)
 * - Other tokens: from DeFiLlama or CoinGecko
 *
 * Usage:
 *   npx tsx backend/src/scripts/updateStablecoinPrices.ts
 *   npm run update:stablecoin-prices
 *
 * Environment variables:
 *   ENABLE_DEFILLAMA_API - Use DeFiLlama (default: true)
 *   ENABLE_COINGECKO_API - Use CoinGecko when DeFiLlama misses (default: true)
 *   COINGECKO_API_KEY - Optional CoinGecko Pro API key
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import axios from 'axios'
import type { LocalTokenDataSource } from '../types/dataSource.types.js'
import { TokenKey } from '../constants/tokenKeys.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const STABLECOINS_FILE = path.resolve(__dirname, '../web/stablecoins.json')
const BACKUP_FILE = path.resolve(__dirname, '../web/stablecoins.json.backup')

// CoinGecko platform mapping (chainId -> platform id)
const PLATFORM_MAP: Record<number, string> = {
  1: 'ethereum',
  11155111: 'ethereum',
  137: 'polygon-pos',
  42161: 'arbitrum-one',
  10: 'optimistic-ethereum',
  8453: 'base',
  56: 'binance-smart-chain',
  43114: 'avalanche',
  42220: 'celo',
  81457: 'blast',
  324: 'zksync',
  7777777: 'base',
  101: 'solana',
  196: 'ethereum',   // Astrochain Sepolia
  480: 'ethereum',  // World Chain
  1868: 'ethereum', // Soneium
  130: 'ethereum',  // Unichain
  1301: 'ethereum', // Monad Testnet
}

// DeFiLlama chain mapping (chainId -> chain id for coins.llama.fi)
const DEFILLAMA_CHAIN_MAP: Record<number, string> = {
  1: 'ethereum',
  11155111: 'ethereum',
  137: 'polygon',
  42161: 'arbitrum',
  10: 'optimism',
  8453: 'base',
  56: 'bsc',
  43114: 'avalanche',
  42220: 'celo',
  81457: 'blast',
  324: 'zksync',
  7777777: 'zora',
  101: 'solana',
  1301: 'ethereum', // Monad testnet - try mainnet addrs
  1868: 'ethereum', // Soneium
  130: 'ethereum',  // Unichain
  480: 'ethereum',  // Worldchain
  196: 'ethereum',  // Unichain Sepolia
}

/** Known stablecoins - use 1.0 USD pegged price instead of CoinGecko */
const STABLECOIN_SYMBOLS = new Set([
  TokenKey.USDC,
  TokenKey.USDT,
  TokenKey.DAI,
  TokenKey.USDB_BLAST,
  TokenKey.CUSD_CELO,
  TokenKey.BUSD_BSC,
  'USDB',
  'CUSD',
  'BUSD',
  'USDCE',
  'USDC.E',
])

interface SimpleTokenPriceEntry {
  usd?: number
  usd_market_cap?: number
  usd_24h_vol?: number
  usd_24h_change?: number
}

/** Max addresses per CoinGecko request (free tier often fails with many) */
const BATCH_SIZE = 3

interface DefiLlamaPriceEntry {
  price?: number
  decimals?: number
  symbol?: string
}

/** Fetch all token prices from DeFiLlama in one request (no rate limit) */
async function fetchPricesFromDefiLlama(
  tokens: Array<{ chainId: number; address: string }>
): Promise<Map<string, DefiLlamaPriceEntry>> {
  if (process.env.ENABLE_DEFILLAMA_API === 'false') return new Map()
  const pairs: string[] = []
  for (const t of tokens) {
    const chain = DEFILLAMA_CHAIN_MAP[t.chainId]
    if (!chain) continue
    const addr = chain === 'solana' ? t.address : t.address.toLowerCase()
    pairs.push(`${chain}:${addr}`)
  }
  if (pairs.length === 0) return new Map()
  try {
    const url = `https://coins.llama.fi/prices/current/${[...new Set(pairs)].join(',')}`
    const res = await axios.get<{ coins?: Record<string, DefiLlamaPriceEntry> }>(url, {
      timeout: 15000,
      headers: { Accept: 'application/json' },
    })
    const coins = res.data?.coins ?? {}
    const map = new Map<string, DefiLlamaPriceEntry>()
    for (const [key, entry] of Object.entries(coins)) {
      if (entry?.price != null) map.set(key.toLowerCase(), entry)
    }
    return map
  } catch {
    return new Map()
  }
}

/** Normalize address for CoinGecko: EVM lowercase, Solana base58 as-is */
function normalizeAddress(chainId: number, address: string): string {
  return chainId === 101 ? address : address.toLowerCase()
}

/** Use Pro API when key is set (higher limits) */
function getCoinGeckoBaseUrl(): string {
  return process.env.COINGECKO_API_KEY
    ? 'https://pro-api.coingecko.com/api/v3'
    : 'https://api.coingecko.com/api/v3'
}

/**
 * Fetch prices for tokens (Simple Token Price API).
 * Chunks addresses by BATCH_SIZE - free tier often returns empty for large batches.
 */
async function fetchBatchPricesFromCoinGecko(
  platform: string,
  addresses: string[]
): Promise<Record<string, SimpleTokenPriceEntry>> {
  const enableApi = process.env.ENABLE_COINGECKO_API !== 'false'
  if (!enableApi || addresses.length === 0) return {}

  const baseUrl = getCoinGeckoBaseUrl()
  const apiKey = process.env.COINGECKO_API_KEY
  const merged: Record<string, SimpleTokenPriceEntry> = {}
  const unique = [...new Set(addresses)]

  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const chunk = unique.slice(i, i + BATCH_SIZE)
    const contractAddresses = chunk.join(',')
    const params = new URLSearchParams({
      contract_addresses: contractAddresses,
      vs_currencies: 'usd',
      include_market_cap: 'true',
      include_24hr_vol: 'true',
      include_24hr_change: 'true',
    })
    if (apiKey) params.set('x_cg_demo_api_key', apiKey)

    try {
      const url = `${baseUrl}/simple/token_price/${platform}?${params}`
      const response = await axios.get<Record<string, SimpleTokenPriceEntry>>(url, {
        timeout: 15000,
        headers: {
          'User-Agent': 'Uniswap-Interface/1.0',
          Accept: 'application/json',
          ...(apiKey ? { 'x-cg-demo-api-key': apiKey } : {}),
        },
      })
      const data = response.data ?? {}
      for (const [addr, entry] of Object.entries(data)) {
        if (entry && typeof entry === 'object') {
          const key = platform === 'solana' ? addr : addr.toLowerCase()
          merged[key] = entry
        }
      }
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 429) {
        console.warn(`  ⚠ Rate limited (${platform})`)
      }
    }
    if (i + BATCH_SIZE < unique.length) {
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
  return merged
}

/** Fetch native token prices by CoinGecko coin IDs (e.g. avalanche-2 for AVAX/WAVAX) */
async function fetchNativePricesFromCoinGecko(
  coinIds: string[]
): Promise<Record<string, SimpleTokenPriceEntry>> {
  if (process.env.ENABLE_COINGECKO_API === 'false' || coinIds.length === 0) return {}
  const baseUrl = getCoinGeckoBaseUrl()
  const params = new URLSearchParams({
    ids: [...new Set(coinIds)].join(','),
    vs_currencies: 'usd',
    include_market_cap: 'true',
    include_24hr_vol: 'true',
    include_24hr_change: 'true',
  })
  const apiKey = process.env.COINGECKO_API_KEY
  if (apiKey) params.set('x_cg_demo_api_key', apiKey)
  try {
    const url = `${baseUrl}/simple/price?${params}`
    const res = await axios.get<Record<string, SimpleTokenPriceEntry>>(url, {
      timeout: 15000,
      headers: {
        'User-Agent': 'Uniswap-Interface/1.0',
        Accept: 'application/json',
        ...(apiKey ? { 'x-cg-demo-api-key': apiKey } : {}),
      },
    })
    return res.data ?? {}
  } catch {
    return {}
  }
}

/**
 * Update all token prices and market data from CoinGecko.
 * Stablecoins use 1.0 USD (pegged); others use CoinGecko current_price.usd.
 */
async function updateStablecoinPrices() {
  console.log('🚀 Updating stablecoin prices and market data...\n')

  // Check if file exists
  if (!fs.existsSync(STABLECOINS_FILE)) {
    console.error(`❌ File not found: ${STABLECOINS_FILE}`)
    process.exit(1)
  }

  // Create backup
  console.log('📋 Creating backup...')
  fs.copyFileSync(STABLECOINS_FILE, BACKUP_FILE)
  console.log(`   ✓ Backup created: ${BACKUP_FILE}\n`)

  // Read stablecoins.json
  console.log('📖 Reading stablecoins.json...')
  const fileContent = fs.readFileSync(STABLECOINS_FILE, 'utf-8')
  const stablecoins = JSON.parse(fileContent) as LocalTokenDataSource[]

  if (!Array.isArray(stablecoins)) {
    console.error('❌ stablecoins.json must contain a JSON array')
    process.exit(1)
  }

  console.log(`   ✓ Found ${stablecoins.length} tokens\n`)

  // Collect valid tokens and group by platform
  type TokenWithPlatform = LocalTokenDataSource & { platform: string; normalizedAddr: string }
  const tokensWithPlatform: TokenWithPlatform[] = []
  const platformToAddresses = new Map<string, string[]>()

  for (const token of stablecoins) {
    if (!token.market || !token.chainId || !token.address) continue
    const platform = PLATFORM_MAP[token.chainId]
    if (!platform) continue
    const normalizedAddr = normalizeAddress(token.chainId, token.address)
    tokensWithPlatform.push({ ...token, platform, normalizedAddr } as TokenWithPlatform)
    const addrs = platformToAddresses.get(platform) ?? []
    if (!addrs.includes(normalizedAddr)) addrs.push(normalizedAddr)
    platformToAddresses.set(platform, addrs)
  }

  // 1. DeFiLlama (primary - one request, no rate limit)
  console.log('📊 Fetching prices from DeFiLlama...')
  const defiLlamaPrices = await fetchPricesFromDefiLlama(
    tokensWithPlatform.map((t) => ({ chainId: t.chainId!, address: t.address! }))
  )
  console.log(`   ✓ DeFiLlama: ${defiLlamaPrices.size} tokens\n`)

  // 2. CoinGecko (fallback for tokens DeFiLlama missed)
  console.log('📊 Fetching remaining from CoinGecko...\n')
  const platformResults = new Map<string, Record<string, SimpleTokenPriceEntry>>()
  const platforms = [...platformToAddresses.keys()]
  for (let i = 0; i < platforms.length; i++) {
    const platform = platforms[i]
    if (i > 0) await new Promise((r) => setTimeout(r, 1200))
    const addrs = platformToAddresses.get(platform) ?? []
    const data = await fetchBatchPricesFromCoinGecko(platform, addrs)
    platformResults.set(platform, data)
    const hit = Object.keys(data).length
    if (hit > 0) console.log(`  📡 ${platform}: ${hit}/${addrs.length} tokens`)
  }

  // Build fallback: same symbol price from any chain (e.g. WETH on Arbitrum -> use ETH mainnet)
  const priceBySymbol = new Map<string, number>()
  for (const token of tokensWithPlatform) {
    const symbol = token.symbol?.toUpperCase() ?? ''
    const defiLlamaChain = DEFILLAMA_CHAIN_MAP[token.chainId!]
    const defiLlamaKey = defiLlamaChain
      ? `${defiLlamaChain}:${(defiLlamaChain === 'solana' ? token.address : token.address?.toLowerCase()) ?? ''}`
      : ''
    const defiEntry = defiLlamaKey ? defiLlamaPrices.get(defiLlamaKey.toLowerCase()) : null
    const cgBatch = platformResults.get(token.platform) ?? {}
    const cgEntry = cgBatch[token.normalizedAddr] ?? cgBatch[String(token.normalizedAddr).toLowerCase()]
    const priceFromApi = defiEntry?.price ?? cgEntry?.usd
    if (symbol && priceFromApi != null && priceFromApi > 0) {
      const existing = priceBySymbol.get(symbol)
      if (!existing || (priceFromApi >= 0.01 && priceFromApi <= 1e7)) {
        priceBySymbol.set(symbol, priceFromApi)
      }
    }
  }
  // Bridged stablecoins -> 1.0
  for (const s of ['DAI.E', 'USDCE', 'USDC.E']) {
    if (!priceBySymbol.has(s)) priceBySymbol.set(s, 1)
  }
  // Native = wrapped 1:1
  const wbnbPrice = priceBySymbol.get('WBNB')
  if (wbnbPrice && !priceBySymbol.has('BNB')) priceBySymbol.set('BNB', wbnbPrice)
  const wavaxPrice = priceBySymbol.get('WAVAX') ?? priceBySymbol.get('AVAX')
  if (wavaxPrice) {
    if (!priceBySymbol.has('WAVAX')) priceBySymbol.set('WAVAX', wavaxPrice)
    if (!priceBySymbol.has('AVAX')) priceBySymbol.set('AVAX', wavaxPrice)
  }

  // WAVAX/AVAX fallback: DeFiLlama may not return WAVAX contract price; fetch native AVAX from CoinGecko
  if (!priceBySymbol.has('WAVAX') && !priceBySymbol.has('AVAX')) {
    const nativePrices = await fetchNativePricesFromCoinGecko(['avalanche-2'])
    const avaxPrice = nativePrices['avalanche-2']?.usd
    if (avaxPrice != null && avaxPrice > 0) {
      priceBySymbol.set('WAVAX', avaxPrice)
      priceBySymbol.set('AVAX', avaxPrice)
    }
  }

  // Apply results to each token (DeFiLlama first, then CoinGecko, then symbol fallback)
  let updatedCount = 0
  let marketDataFetched = 0

  for (const token of tokensWithPlatform) {
    const symbol = token.symbol?.toUpperCase() ?? ''
    const isStablecoin = symbol && STABLECOIN_SYMBOLS.has(symbol)
    const chainId = token.chainId!
    const addr = token.address!
    const defiLlamaChain = DEFILLAMA_CHAIN_MAP[chainId]
    const defiLlamaKey = defiLlamaChain
      ? `${defiLlamaChain}:${defiLlamaChain === 'solana' ? addr : addr.toLowerCase()}`
      : ''
    const defiEntry = defiLlamaKey ? defiLlamaPrices.get(defiLlamaKey.toLowerCase()) : null
    const cgBatch = platformResults.get(token.platform) ?? {}
    const cgEntry = cgBatch[token.normalizedAddr] ?? cgBatch[String(token.normalizedAddr).toLowerCase()]

    // Prefer DeFiLlama, then CoinGecko, then same-symbol fallback (e.g. WETH on zkSync -> ETH price)
    const priceFromApi = defiEntry?.price ?? cgEntry?.usd
    const fallbackPrice = priceBySymbol.get(symbol)
    const price = isStablecoin
      ? 1.0
      : (priceFromApi ?? fallbackPrice ?? token.market?.price?.value ?? 0)

    if (token.market?.price && price > 0) {
      token.market.price.value = price
    }
    if (isStablecoin) {
      if (token.market?.priceHigh52W) token.market.priceHigh52W.value = 1.01
      if (token.market?.priceLow52W) token.market.priceLow52W.value = 0.99
    }
    if (cgEntry) {
      if (token.market?.marketCap && cgEntry.usd_market_cap != null)
        token.market.marketCap.value = cgEntry.usd_market_cap
      if (token.market?.volume24H && cgEntry.usd_24h_vol != null)
        token.market.volume24H.value = cgEntry.usd_24h_vol
      if (token.market?.pricePercentChange && cgEntry.usd_24h_change != null)
        token.market.pricePercentChange.value = cgEntry.usd_24h_change
    }
    if (!defiEntry && !cgEntry && !isStablecoin && token.market?.pricePercentChange) {
      token.market.pricePercentChange.value = 0
    }

    if (defiEntry || cgEntry || isStablecoin || (fallbackPrice != null && price > 0)) {
      marketDataFetched++
      const priceStr =
        price >= 1e6 ? `$${(price / 1e6).toFixed(0)}M` : price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(6)}`
      const capStr = cgEntry?.usd_market_cap ? `$${(cgEntry.usd_market_cap / 1e9).toFixed(2)}B` : 'N/A'
      const src = defiEntry ? 'DeFiLlama' : cgEntry ? 'CoinGecko' : fallbackPrice != null ? 'fallback' : 'peg'
      console.log(`  ✅ ${token.chain}:${symbol} - ${priceStr} (${src}) ${capStr !== 'N/A' ? `MCap: ${capStr}` : ''}`)
    } else {
      console.log(`  ⚠️  ${token.chain}:${symbol} - No price data`)
    }
    updatedCount++
  }

  if (updatedCount === 0) {
    console.log('⚠️  No tokens found to update')
    return
  }

  // Write updated file
  console.log(`\n📝 Writing updated stablecoins.json...`)
  fs.writeFileSync(
    STABLECOINS_FILE,
    JSON.stringify(stablecoins, null, 2),
    'utf-8'
  )

  console.log(`✅ Updated ${updatedCount} token prices and market data`)
  console.log(`   File: ${STABLECOINS_FILE}\n`)

  // Summary
  console.log('📊 Summary:')
  console.log(`   ✅ Updated: ${updatedCount}`)
  console.log(`   📈 Market data fetched: ${marketDataFetched}`)
  console.log(`   📝 Total tokens: ${stablecoins.length}`)
  console.log(`   💾 Backup: ${BACKUP_FILE}`)
  console.log(`\n💡 Note: TVL (totalValueLocked) should be updated from local pool data or subgraph queries.\n`)
}

// Run if called directly
if (import.meta.url.endsWith(process.argv[1]) || import.meta.url.includes('updateStablecoinPrices.ts')) {
  updateStablecoinPrices().catch((error) => {
    console.error('❌ Error updating stablecoin prices:', error)
    process.exit(1)
  })
}

export { updateStablecoinPrices }

