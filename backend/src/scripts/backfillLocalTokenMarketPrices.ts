/**
 * Backfill localTokens.json market prices (production-aligned TokenMarket shape).
 *
 * Modes:
 *   default       — peg stablecoins at $1; patch missing market.price for known stables
 *   --fetch-live  — fetch real USD prices from DeFiLlama / CoinGecko (production APIs)
 *   --dry-run     — report only, no write
 *
 * Usage:
 *   npx tsx src/scripts/backfillLocalTokenMarketPrices.ts
 *   npx tsx src/scripts/backfillLocalTokenMarketPrices.ts --fetch-live
 *   npx tsx src/scripts/backfillLocalTokenMarketPrices.ts --fetch-live --dry-run
 *
 * Env (same as updateStablecoinPrices.ts):
 *   ENABLE_DEFILLAMA_API (default true), ENABLE_COINGECKO_API (default true), COINGECKO_API_KEY
 */

import fs from 'node:fs'
import path from 'node:path'
import { STABLECOIN_ADDRESSES, getChainId } from '../constants/chainAddresses.js'
import { Chain } from '../types/chain.js'
import { Currency, GraphQLTypename } from '../types/graphql.js'
import type { Amount, LocalTokenDataSource, TokenMarket } from '../types/dataSource.types.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import {
  fetchProductionUsdPrices,
  isKnownStablecoinSymbol,
  normalizeAddressForPriceApi,
  type ProductionTokenPriceTarget,
} from './lib/productionTokenUsdPrices.js'

const LOCAL_TOKENS_FILE = path.join(getBackendWebDir(), 'localTokens.json')
const BACKUP_FILE = path.join(getBackendWebDir(), 'localTokens.backup.market-prices.json')

function tokenLookupKey(chainId: number, address: string, chain?: Chain | number | string): string {
  const isSolana = chain === Chain.Solana || chain === 101 || chainId === 101
  return `${chainId}:${isSolana ? address : address.toLowerCase()}`
}

function readCurrentPrice(token: LocalTokenDataSource): number {
  const fromMarket = token.market?.price?.value
  if (fromMarket != null && Number.isFinite(Number(fromMarket)) && Number(fromMarket) > 0) {
    return Number(fromMarket)
  }
  if (token.price != null && Number.isFinite(Number(token.price)) && Number(token.price) > 0) {
    return Number(token.price)
  }
  return 0
}

function ensureTokenMarket(token: LocalTokenDataSource): TokenMarket {
  const chainId = token.chainId ?? 0
  const address = String(token.address ?? '')
  const tokenId = tokenLookupKey(chainId, address, token.chain)
  if (!token.market) {
    token.market = {
      id: `${tokenId}:market`,
      __typename: GraphQLTypename.TokenMarket,
      priceSource: 'SUBGRAPH_V3',
    }
  }
  return token.market
}

function setAmountField(
  market: TokenMarket,
  field: keyof Pick<TokenMarket, 'price' | 'priceHigh52W' | 'priceLow52W'>,
  tokenId: string,
  value: number,
): void {
  const existing = market[field] as Amount | undefined
  if (existing && typeof existing === 'object') {
    existing.value = value
    existing.currency = Currency.Usd
    return
  }
  market[field] = {
    __typename: GraphQLTypename.Amount,
    id: `${tokenId}:${field}`,
    value,
    currency: Currency.Usd,
  }
}

function applyPriceToToken(
  token: LocalTokenDataSource,
  priceUsd: number,
  _source: string,
): boolean {
  if (!(priceUsd > 0 && Number.isFinite(priceUsd))) {
    return false
  }
  const chainId = token.chainId
  const address = token.address
  if (chainId == null || !address) {
    return false
  }
  const tokenId = tokenLookupKey(chainId, address, token.chain)
  const market = ensureTokenMarket(token)
  setAmountField(market, 'price', tokenId, priceUsd)
  if (isKnownStablecoinSymbol(token.symbol)) {
    setAmountField(market, 'priceHigh52W', tokenId, 1.01)
    setAmountField(market, 'priceLow52W', tokenId, 0.99)
  } else {
    setAmountField(market, 'priceHigh52W', tokenId, priceUsd)
    setAmountField(market, 'priceLow52W', tokenId, priceUsd)
  }
  token.price = priceUsd
  return true
}

function patchStablecoinPegsInPlace(tokens: LocalTokenDataSource[]): number {
  let count = 0
  for (const token of tokens) {
    if (!isKnownStablecoinSymbol(token.symbol)) {
      continue
    }
    if (readCurrentPrice(token) > 0) {
      continue
    }
    if (applyPriceToToken(token, 1, 'peg')) {
      count++
    }
  }
  return count
}

function ensureStablecoinEntriesFromConstants(tokens: LocalTokenDataSource[]): number {
  const indexByKey = new Map<string, number>()
  tokens.forEach((t, i) => {
    if (t.chainId != null && t.address) {
      indexByKey.set(tokenLookupKey(t.chainId, t.address, t.chain), i)
    }
  })

  let added = 0
  for (const [chain, stableMap] of Object.entries(STABLECOIN_ADDRESSES)) {
    if (!stableMap) {
      continue
    }
    const chainEnum = chain as Chain
    let resolvedChainId: number
    try {
      resolvedChainId = getChainId(chainEnum)
    } catch {
      continue
    }

    for (const [symbolKey, address] of Object.entries(stableMap)) {
      if (!address) {
        continue
      }
      const key = tokenLookupKey(resolvedChainId, address, chainEnum)
      if (indexByKey.has(key)) {
        continue
      }
      const tokenId = key
      const entry: LocalTokenDataSource = {
        id: tokenId,
        chainId: resolvedChainId,
        chain: chainEnum,
        address: chainEnum === Chain.Solana ? address : address.toLowerCase(),
        symbol: symbolKey.replace(/_ARBITRUM.*|_OPTIMISM.*|_POLYGON.*|_BNB.*|_AVALANCHE.*|_CELO.*|_BLAST.*|_BASE.*|_ONE$/i, '').slice(0, 10),
        name: symbolKey,
        decimals: chainEnum === Chain.Solana ? 6 : 18,
        ...(chainEnum === Chain.Solana ? {} : { standard: 'ERC20' as const }),
        price: 1,
        market: {
          id: `${tokenId}:market`,
          __typename: GraphQLTypename.TokenMarket,
          priceSource: 'SUBGRAPH_V3',
          price: {
            __typename: GraphQLTypename.Amount,
            id: `${tokenId}:price`,
            value: 1,
            currency: Currency.Usd,
          },
        },
      }
      tokens.push(entry)
      indexByKey.set(key, tokens.length - 1)
      added++
      console.log(`ADD ${key}: stablecoin from STABLECOIN_ADDRESSES (${symbolKey})`)
    }
  }
  return added
}

async function fetchLivePrices(tokens: LocalTokenDataSource[]): Promise<number> {
  const targets: ProductionTokenPriceTarget[] = []
  for (const token of tokens) {
    if (readCurrentPrice(token) > 0) {
      continue
    }
    if (token.chainId == null || !token.address) {
      continue
    }
    targets.push({
      chainId: token.chainId,
      address: token.address,
      symbol: token.symbol ?? undefined,
    })
  }

  if (targets.length === 0) {
    console.log('fetch-live: all tokens already have prices')
    return 0
  }

  console.log(`fetch-live: requesting production USD prices for ${targets.length} tokens...`)
  const prices = await fetchProductionUsdPrices(targets, (message) => {
    console.log(message)
  })
  let updated = 0
  for (const token of tokens) {
    if (readCurrentPrice(token) > 0) {
      continue
    }
    if (token.chainId == null || !token.address) {
      continue
    }
    const key = `${token.chainId}:${normalizeAddressForPriceApi(token.chainId, token.address)}`
    const hit = prices.get(key)
    if (hit && applyPriceToToken(token, hit.priceUsd, hit.source)) {
      updated++
      console.log(`LIVE ${key} ${token.symbol ?? '?'} → $${hit.priceUsd} (${hit.source})`)
    }
  }
  return updated
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run')
  const fetchLive = process.argv.includes('--fetch-live')

  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`Missing ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  const tokens = JSON.parse(fs.readFileSync(LOCAL_TOKENS_FILE, 'utf-8')) as LocalTokenDataSource[]
  if (!Array.isArray(tokens)) {
    console.error('localTokens.json must be a JSON array')
    process.exit(1)
  }

  const stablePatched = patchStablecoinPegsInPlace(tokens)
  const stableAdded = ensureStablecoinEntriesFromConstants(tokens)
  const liveUpdated = fetchLive ? await fetchLivePrices(tokens) : 0

  console.log(
    `Summary: stablecoin peg patched=${stablePatched}, stablecoin entries added=${stableAdded}, live prices=${liveUpdated}`,
  )

  if (dryRun) {
    console.log('Dry run — no files written.')
    return
  }

  fs.copyFileSync(LOCAL_TOKENS_FILE, BACKUP_FILE)
  fs.writeFileSync(LOCAL_TOKENS_FILE, `${JSON.stringify(tokens, null, 2)}\n`, 'utf-8')
  console.log(`Wrote ${LOCAL_TOKENS_FILE} (backup: ${BACKUP_FILE})`)
}

void main()
