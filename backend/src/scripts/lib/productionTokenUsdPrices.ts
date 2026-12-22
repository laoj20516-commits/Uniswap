/**
 * Production-aligned USD price fetch for local token backfill scripts.
 * Sources (same order as updateStablecoinPrices.ts): DeFiLlama → CoinGecko → symbol fallback.
 */

import axios from 'axios'
import { TokenKey } from '../../constants/tokenKeys.js'

export const DEFILLAMA_CHAIN_MAP: Record<number, string> = {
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
  1301: 'ethereum',
  1868: 'ethereum',
  130: 'ethereum',
  480: 'ethereum',
  196: 'ethereum',
}

export const COINGECKO_PLATFORM_MAP: Record<number, string> = {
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
  196: 'ethereum',
  480: 'ethereum',
  1868: 'ethereum',
  130: 'ethereum',
  1301: 'ethereum',
}

const STABLECOIN_SYMBOLS = new Set<string>([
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
  'USDP',
  'PAX',
  'TUSD',
  'FRAX',
  'LUSD',
  'GUSD',
  'USDD',
  'MIM',
  'USDE',
  'USD0',
  'EURC',
])

export interface ProductionTokenPriceTarget {
  chainId: number
  address: string
  symbol?: string | null
}

export interface ProductionUsdPriceResult {
  priceUsd: number
  source: 'peg' | 'defillama' | 'coingecko' | 'symbol_fallback'
}

interface DefiLlamaPriceEntry {
  price?: number
}

interface CoinGeckoPriceEntry {
  usd?: number
}

const COINGECKO_BATCH_SIZE = 3
/** DeFiLlama URL length limit — chunk large token lists. */
const DEFILLAMA_CHUNK_SIZE = 120

export function normalizeAddressForPriceApi(chainId: number, address: string): string {
  return DEFILLAMA_CHAIN_MAP[chainId] === 'solana' ? address : address.toLowerCase()
}

export function isKnownStablecoinSymbol(symbol: string | null | undefined): boolean {
  if (!symbol) {
    return false
  }
  const upper = symbol.trim().toUpperCase()
  return STABLECOIN_SYMBOLS.has(upper) || upper.startsWith('USD')
}

function getCoinGeckoBaseUrl(): string {
  return process.env.COINGECKO_API_KEY
    ? 'https://pro-api.coingecko.com/api/v3'
    : 'https://api.coingecko.com/api/v3'
}

async function fetchDefiLlamaChunk(pairs: string[]): Promise<Map<string, DefiLlamaPriceEntry>> {
  const out = new Map<string, DefiLlamaPriceEntry>()
  if (pairs.length === 0) {
    return out
  }
  try {
    const url = `https://coins.llama.fi/prices/current/${pairs.join(',')}`
    const res = await axios.get<{ coins?: Record<string, DefiLlamaPriceEntry> }>(url, {
      timeout: 30000,
      headers: { Accept: 'application/json' },
    })
    for (const [key, value] of Object.entries(res.data?.coins ?? {})) {
      out.set(key.toLowerCase(), value)
    }
  } catch {
    // partial failure — caller continues with next chunk
  }
  return out
}

export async function fetchPricesFromDefiLlama(
  tokens: ProductionTokenPriceTarget[],
  onProgress?: (message: string) => void,
): Promise<Map<string, DefiLlamaPriceEntry>> {
  if (process.env.ENABLE_DEFILLAMA_API === 'false') {
    return new Map()
  }
  const pairs: string[] = []
  for (const t of tokens) {
    const chain = DEFILLAMA_CHAIN_MAP[t.chainId]
    if (!chain) {
      continue
    }
    pairs.push(`${chain}:${normalizeAddressForPriceApi(t.chainId, t.address)}`)
  }
  const uniquePairs = [...new Set(pairs)]
  if (uniquePairs.length === 0) {
    return new Map()
  }

  const out = new Map<string, DefiLlamaPriceEntry>()
  const chunks: string[][] = []
  for (let i = 0; i < uniquePairs.length; i += DEFILLAMA_CHUNK_SIZE) {
    chunks.push(uniquePairs.slice(i, i + DEFILLAMA_CHUNK_SIZE))
  }
  for (let i = 0; i < chunks.length; i++) {
    onProgress?.(`DeFiLlama chunk ${i + 1}/${chunks.length} (${chunks[i]!.length} tokens)...`)
    const chunkResult = await fetchDefiLlamaChunk(chunks[i]!)
    for (const [key, value] of chunkResult) {
      out.set(key, value)
    }
    if (i + 1 < chunks.length) {
      await new Promise((r) => setTimeout(r, 300))
    }
  }
  onProgress?.(`DeFiLlama resolved ${out.size}/${uniquePairs.length} tokens`)
  return out
}

export async function fetchBatchPricesFromCoinGecko(
  platform: string,
  addresses: string[],
  onBatchProgress?: (done: number, total: number) => void,
): Promise<Record<string, CoinGeckoPriceEntry>> {
  if (process.env.ENABLE_COINGECKO_API === 'false' || addresses.length === 0) {
    return {}
  }
  const baseUrl = getCoinGeckoBaseUrl()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (process.env.COINGECKO_API_KEY) {
    headers['x-cg-pro-api-key'] = process.env.COINGECKO_API_KEY
  }
  const merged: Record<string, CoinGeckoPriceEntry> = {}
  for (let i = 0; i < addresses.length; i += COINGECKO_BATCH_SIZE) {
    const batch = addresses.slice(i, i + COINGECKO_BATCH_SIZE)
    try {
      const url = `${baseUrl}/simple/token_price/${platform}?contract_addresses=${batch.join(',')}&vs_currencies=usd`
      const res = await axios.get<Record<string, CoinGeckoPriceEntry>>(url, { timeout: 15000, headers })
      Object.assign(merged, res.data ?? {})
      onBatchProgress?.(Math.min(i + COINGECKO_BATCH_SIZE, addresses.length), addresses.length)
      if (i + COINGECKO_BATCH_SIZE < addresses.length) {
        await new Promise((r) => setTimeout(r, 1200))
      }
    } catch {
      onBatchProgress?.(Math.min(i + COINGECKO_BATCH_SIZE, addresses.length), addresses.length)
    }
  }
  return merged
}

function defiLlamaKey(chainId: number, address: string): string | null {
  const chain = DEFILLAMA_CHAIN_MAP[chainId]
  if (!chain) {
    return null
  }
  return `${chain}:${normalizeAddressForPriceApi(chainId, address)}`.toLowerCase()
}

export async function fetchProductionUsdPrices(
  targets: ProductionTokenPriceTarget[],
  onProgress?: (message: string) => void,
): Promise<Map<string, ProductionUsdPriceResult>> {
  const results = new Map<string, ProductionUsdPriceResult>()
  const lookupKey = (t: ProductionTokenPriceTarget): string =>
    `${t.chainId}:${normalizeAddressForPriceApi(t.chainId, t.address)}`

  const nonPegTargets = targets.filter((t) => !isKnownStablecoinSymbol(t.symbol))
  for (const t of targets) {
    if (isKnownStablecoinSymbol(t.symbol)) {
      results.set(lookupKey(t), { priceUsd: 1, source: 'peg' })
    }
  }

  const log = (message: string): void => {
    onProgress?.(message)
  }

  const defiLlamaPrices = await fetchPricesFromDefiLlama(nonPegTargets, log)

  const platformToAddresses = new Map<string, string[]>()
  for (const t of nonPegTargets) {
    const key = defiLlamaKey(t.chainId, t.address)
    const defiHit = key ? defiLlamaPrices.get(key) : undefined
    if (defiHit?.price != null && defiHit.price > 0) {
      continue
    }
    const platform = COINGECKO_PLATFORM_MAP[t.chainId]
    if (!platform) {
      continue
    }
    const addr = normalizeAddressForPriceApi(t.chainId, t.address)
    const addrs = platformToAddresses.get(platform) ?? []
    if (!addrs.includes(addr)) {
      addrs.push(addr)
    }
    platformToAddresses.set(platform, addrs)
  }

  const coinGeckoByPlatform = new Map<string, Record<string, CoinGeckoPriceEntry>>()
  const platforms = [...platformToAddresses.keys()]
  const cgTotal = platforms.reduce((sum, p) => sum + (platformToAddresses.get(p)?.length ?? 0), 0)
  log(`CoinGecko fallback for ${cgTotal} tokens across ${platforms.length} platforms...`)

  for (let i = 0; i < platforms.length; i++) {
    const platform = platforms[i]!
    const addrs = platformToAddresses.get(platform) ?? []
    if (addrs.length === 0) {
      continue
    }
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 1200))
    }
    log(`CoinGecko ${platform} (${addrs.length} tokens, batch size ${COINGECKO_BATCH_SIZE})...`)
    const data = await fetchBatchPricesFromCoinGecko(platform, addrs, (done, total) => {
      if (done === total || done % 30 === 0) {
        log(`  ${platform}: ${done}/${total}`)
      }
    })
    coinGeckoByPlatform.set(platform, data)
  }

  const priceBySymbol = new Map<string, number>()
  for (const t of nonPegTargets) {
    const key = defiLlamaKey(t.chainId, t.address)
    const defiEntry = key ? defiLlamaPrices.get(key) : undefined
    const platform = COINGECKO_PLATFORM_MAP[t.chainId]
    const normalized = normalizeAddressForPriceApi(t.chainId, t.address)
    const cgEntry = platform ? coinGeckoByPlatform.get(platform)?.[normalized] : undefined
    const price = defiEntry?.price ?? cgEntry?.usd
    const symbol = t.symbol?.toUpperCase() ?? ''
    if (symbol && price != null && price > 0) {
      priceBySymbol.set(symbol, price)
    }
  }

  for (const t of nonPegTargets) {
    const resultKey = lookupKey(t)
    if (results.has(resultKey)) {
      continue
    }
    const key = defiLlamaKey(t.chainId, t.address)
    const defiEntry = key ? defiLlamaPrices.get(key) : undefined
    const platform = COINGECKO_PLATFORM_MAP[t.chainId]
    const normalized = normalizeAddressForPriceApi(t.chainId, t.address)
    const cgEntry = platform ? coinGeckoByPlatform.get(platform)?.[normalized] : undefined
    const fromApi = defiEntry?.price ?? cgEntry?.usd
    if (fromApi != null && fromApi > 0) {
      results.set(resultKey, {
        priceUsd: fromApi,
        source: defiEntry?.price != null ? 'defillama' : 'coingecko',
      })
      continue
    }
    const symbol = t.symbol?.toUpperCase() ?? ''
    const fallback = symbol ? priceBySymbol.get(symbol) : undefined
    if (fallback != null && fallback > 0) {
      results.set(resultKey, { priceUsd: fallback, source: 'symbol_fallback' })
    }
  }

  return results
}
