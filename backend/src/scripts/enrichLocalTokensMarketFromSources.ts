/**
 * 对 localTokens.json 中「明显占位/缺抓取」的市价字段做补齐或覆盖。
 *
 * 优先级（按来源依次尝试，先得到的非零可信值胜出）：
 * - 价格：Subgraph → CoinGecko（需 ENABLE_COINGECKO_PRICE_API=true）→ localPools 显式价 → historicalPrice 最新点
 * - 成交量（volume / volume24H / volumeUSD）：Subgraph（token.volumeUSD）→ localPools 汇总 → historicalVolume 最新点
 * - TVL：localPools 半池聚合 → Subgraph（token.totalValueLockedUSD）→ historicalTVL 最新点
 * - 24h / 1h 涨跌幅：CoinGecko market_data → Subgraph 近两日 priceUSD → historicalPrice 序列推算（1h 仅在序列粒度 ≤2h 时用相邻点）
 *
 * 判定「需要补齐」：价/量/TVL 为 null/undefined、非有限数、或 === 0；涨跌幅仅在为 null/undefined 或非有限数时补齐（0% 视为有效已填）。
 *
 * Usage:
 *   cd backend && npx dotenv -e ../.env.defaults -- tsx src/scripts/enrichLocalTokensMarketFromSources.ts
 *   yarn enrich:local-tokens-market
 *
 * Env:
 *   ENRICH_MARKET_CONCURRENCY — 并行 subgraph 请求数（默认 4）
 *   ENRICH_MARKET_MAX — 最多处理条目数（调试用）
 *   ENABLE_COINGECKO_PRICE_API — 与 addMissingTokenPrices 相同
 */

import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { ApolloClient, InMemoryCache, createHttpLink, gql } from '@apollo/client/core/index.js'
import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import {
  pctChangeBetweenPrices,
  needsFillPercentField,
  needsFillTopLevelNumberField,
  type HistPricePoint,
  percentChangeFromHistoricalWindow,
  percentChange1hFromGranularHistorical,
} from './exploreTokenMarketPercentMath.js'

const require = createRequire(import.meta.url)
require('../../../scripts/load-env-defaults.cjs')()

const WEB = getBackendWebDir()
const LOCAL_TOKENS_PATH = path.join(WEB, 'localTokens.json')
const LOCAL_POOLS_PATH = path.join(WEB, 'localPools.json')
const HIST_PRICE_PATH = path.join(WEB, 'historicalPrice.json')
const HIST_VOLUME_PATH = path.join(WEB, 'historicalVolume.json')
const HIST_TVL_PATH = path.join(WEB, 'historicalTVL.json')

const SUBGRAPH_URLS: Record<string, string | undefined> = {
  ETHEREUM:
    process.env.ETHEREUM_SUBGRAPH_URL ||
    process.env.UNISWAP_V3_SUBGRAPH_URL ||
    (process.env.THEGRAPH_API_KEY
      ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/Ei5typKWPepPSgqkaKf3p5bPhgJesnu1RuRpytc2JN1L`
      : 'https://gateway.thegraph.com/api/subgraphs/id/Ei5typKWPepPSgqkaKf3p5bPhgJesnu1RuRpytc2JN1L'),
  POLYGON:
    process.env.POLYGON_SUBGRAPH_URL ||
    (process.env.THEGRAPH_API_KEY
      ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/ianlapham/uniswap-v3-polygon`
      : 'https://api.thegraph.com/subgraphs/name/ianlapham/uniswap-v3-polygon'),
  ARBITRUM:
    process.env.ARBITRUM_SUBGRAPH_URL ||
    (process.env.THEGRAPH_API_KEY
      ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/ianlapham/uniswap-arbitrum-one`
      : 'https://api.thegraph.com/subgraphs/name/ianlapham/uniswap-arbitrum-one'),
  BASE:
    process.env.BASE_SUBGRAPH_URL ||
    (process.env.THEGRAPH_API_KEY
      ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/uniswap/base`
      : 'https://api.thegraph.com/subgraphs/name/uniswap/base'),
  OPTIMISM:
    process.env.OPTIMISM_SUBGRAPH_URL ||
    (process.env.THEGRAPH_API_KEY
      ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/name/ianlapham/optimism-post-regenesis`
      : 'https://api.thegraph.com/subgraphs/name/ianlapham/optimism-post-regenesis'),
}

const CHAIN_ID_TO_SUBGRAPH_CHAIN: Record<number, keyof typeof SUBGRAPH_URLS> = {
  1: 'ETHEREUM',
  137: 'POLYGON',
  42161: 'ARBITRUM',
  8453: 'BASE',
  10: 'OPTIMISM',
}

const COINGECKO_PLATFORM: Record<string, string> = {
  ETHEREUM: 'ethereum',
  POLYGON: 'polygon-pos',
  ARBITRUM: 'arbitrum-one',
  BASE: 'base',
  OPTIMISM: 'optimistic-ethereum',
  BNB: 'binance-smart-chain',
  AVALANCHE: 'avalanche',
  CELO: 'celo',
  BLAST: 'blast',
  ZKSYNC: 'zksync',
}

const COINGECKO_NATIVE_ID: Record<string, string> = {
  ETHEREUM: 'ethereum',
  POLYGON: 'matic-network',
  ARBITRUM: 'ethereum',
  OPTIMISM: 'ethereum',
  BASE: 'ethereum',
  BNB: 'binancecoin',
  AVALANCHE: 'avalanche-2',
  CELO: 'celo',
}

const NATIVE_LOWER = new Set([
  (DEFAULT_NATIVE_ADDRESS ?? '').toLowerCase(),
  '0x0000000000000000000000000000000000000000',
])

const GET_TOKEN_MARKET = gql`
  query EnrichTokenMarket($tokenId: ID!) {
    token(id: $tokenId) {
      id
      volumeUSD
      totalValueLockedUSD
      priceUSD
      derivedETH
    }
    tokenDayDatas(
      first: 2
      orderBy: date
      orderDirection: desc
      where: { token: $tokenId }
    ) {
      date
      priceUSD
      volumeUSD
    }
  }
`

type PoolAgg = { tvlHalfSum: number; volSum: number }

function needsFillAmount(v: unknown): boolean {
  if (v == null) {return true}
  if (typeof v !== 'number') {return true}
  if (!Number.isFinite(v)) {return true}
  return v === 0
}

function parsePositiveNum(v: unknown): number | null {
  if (v == null) {return null}
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  if (!Number.isFinite(n) || n <= 0) {return null}
  return n
}

function poolTvlUsd(pool: Record<string, unknown>): number {
  const tvl = pool.totalValueLockedUSD as { value?: number } | number | string | undefined
  if (tvl && typeof tvl === 'object' && 'value' in tvl) {
    return parsePositiveNum((tvl as { value: unknown }).value) ?? 0
  }
  return parsePositiveNum(tvl as number | string) ?? 0
}

function poolVolumeUsd(pool: Record<string, unknown>): number {
  const vol = pool.volumeUSD as { value?: number } | number | string | undefined
  if (vol && typeof vol === 'object' && 'value' in vol) {
    return parsePositiveNum((vol as { value: unknown }).value) ?? 0
  }
  return parsePositiveNum(vol as number | string) ?? 0
}

function buildPoolAggByToken(pools: unknown[]): Map<string, PoolAgg> {
  const map = new Map<string, PoolAgg>()
  if (!Array.isArray(pools)) {return map}
  for (const p of pools) {
    if (!p || typeof p !== 'object') {continue}
    const pool = p as Record<string, unknown>
    const chainId = pool.chainId
    if (typeof chainId !== 'number') {continue}
    const tvl = poolTvlUsd(pool)
    const vol = poolVolumeUsd(pool)
    if (tvl <= 0 && vol <= 0) {continue}
    const t0 = pool.token0 as { address?: string } | undefined
    const t1 = pool.token1 as { address?: string } | undefined
    for (const tok of [t0, t1]) {
      const addr = tok?.address?.toLowerCase()
      if (!addr || !/^0x[a-f0-9]{40}$/.test(addr)) {continue}
      const key = `${chainId}:${addr}`
      const cur = map.get(key) ?? { tvlHalfSum: 0, volSum: 0 }
      if (tvl > 0) {cur.tvlHalfSum += tvl / 2}
      if (vol > 0) {cur.volSum += vol}
      map.set(key, cur)
    }
  }
  return map
}

function extractExplicitPoolPrice(chainId: number, addressLower: string, pools: unknown[]): number | null {
  if (!Array.isArray(pools)) {return null}
  for (const p of pools) {
    if (!p || typeof p !== 'object') {continue}
    const pool = p as Record<string, unknown>
    if (pool.chainId !== chainId) {continue}
    const a0 = (pool.token0 as { address?: string } | undefined)?.address?.toLowerCase()
    const a1 = (pool.token1 as { address?: string } | undefined)?.address?.toLowerCase()
    const tp0 = pool.token0Price
    const tp1 = pool.token1Price
    if (a0 === addressLower && tp0 != null) {
      const price = typeof tp0 === 'string' ? parseFloat(tp0) : (tp0 as number)
      if (Number.isFinite(price) && price > 0) {return price}
    }
    if (a1 === addressLower && tp1 != null) {
      const price = typeof tp1 === 'string' ? parseFloat(tp1) : (tp1 as number)
      if (Number.isFinite(price) && price > 0) {return price}
    }
  }
  return null
}

function latestHistoricalPoint(
  hist: Record<string, Record<string, Array<{ value?: number; price?: number }>>> | null,
  chainId: number,
  addressLower: string,
  field: 'value' | 'price'
): number | null {
  if (!hist) {return null}
  const byChain = hist[String(chainId)]
  if (!byChain) {return null}
  const series = byChain[addressLower]
  if (!Array.isArray(series) || series.length === 0) {return null}
  const last = series[series.length - 1] as Record<string, unknown>
  const v = field === 'price' ? last.price : last.value
  return parsePositiveNum(v)
}

function createClient(uri: string): ApolloClient<unknown> {
  return new ApolloClient({
    link: createHttpLink({ uri, fetch }),
    cache: new InMemoryCache(),
    defaultOptions: { query: { fetchPolicy: 'network-only', errorPolicy: 'all' } },
  })
}

const subgraphClients = new Map<string, ApolloClient<unknown>>()

function getSubgraphClient(chainKey: string): ApolloClient<unknown> | null {
  const url = SUBGRAPH_URLS[chainKey]
  if (!url) {return null}
  let c = subgraphClients.get(chainKey)
  if (!c) {
    c = createClient(url)
    subgraphClients.set(chainKey, c)
  }
  return c
}

type SubgraphMarket = {
  price: number | null
  volumeUsd: number | null
  tvlUsd: number | null
  /** 由近两日 tokenDayDatas 的 priceUSD 推算 */
  priceChangePct24h: number | null
}

async function fetchSubgraphMarket(chainKey: string, tokenIdLower: string): Promise<SubgraphMarket> {
  const client = getSubgraphClient(chainKey)
  if (!client) {
    return { price: null, volumeUsd: null, tvlUsd: null, priceChangePct24h: null }
  }
  try {
    const { data, errors } = await client.query({
      query: GET_TOKEN_MARKET,
      variables: { tokenId: tokenIdLower },
    })
    if (errors?.length) {
      /* partial data may still exist */
    }
    const tok = data?.token as Record<string, unknown> | null | undefined
    const days = (data?.tokenDayDatas as Array<Record<string, unknown>> | undefined) ?? []
    const day0 = days[0]
    const day1 = days[1]
    const priceFromDay = parsePositiveNum(day0?.priceUSD)
    const priceFromTok = parsePositiveNum(tok?.priceUSD)
    const price = priceFromDay ?? priceFromTok

    const p0 = parsePositiveNum(day0?.priceUSD)
    const p1 = parsePositiveNum(day1?.priceUSD)
    const priceChangePct24h = p0 != null && p1 != null ? pctChangeBetweenPrices(p0, p1) : null

    const volTok = parsePositiveNum(tok?.volumeUSD)
    const volDay = parsePositiveNum(day0?.volumeUSD)
    const volumeUsd = volTok ?? volDay

    const tvlUsd = parsePositiveNum(tok?.totalValueLockedUSD)

    return { price, volumeUsd, tvlUsd, priceChangePct24h }
  } catch {
    return { price: null, volumeUsd: null, tvlUsd: null, priceChangePct24h: null }
  }
}

type CoinGeckoTokenMarket = {
  price: number | null
  priceChangePct24h: number | null
  priceChangePct1h: number | null
}

async function fetchCoinGeckoTokenMarket(chainName: string, addressLower: string): Promise<CoinGeckoTokenMarket | null> {
  if (process.env.ENABLE_COINGECKO_PRICE_API !== 'true') {return null}
  const platform = COINGECKO_PLATFORM[chainName]
  if (!platform) {return null}
  const apiKey = process.env.COINGECKO_API_KEY
  const apiKeyParam = apiKey ? `?x_cg_demo_api_key=${apiKey}` : ''
  let url: string
  if (NATIVE_LOWER.has(addressLower)) {
    const id = COINGECKO_NATIVE_ID[chainName] || 'ethereum'
    url = `https://api.coingecko.com/api/v3/coins/${id}${apiKeyParam}`
  } else {
    url = `https://api.coingecko.com/api/v3/coins/${platform}/contract/${addressLower}${apiKeyParam}`
  }
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Uniswap-Interface/1.0' },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {return null}
    const data = (await res.json()) as {
      market_data?: {
        current_price?: { usd?: number }
        price_change_percentage_24h?: number
        price_change_percentage_1h?: number
        price_change_percentage_1h_in_currency?: { usd?: number }
      }
    }
    const md = data?.market_data
    const price = parsePositiveNum(md?.current_price?.usd)
    const priceChangePct24h =
      typeof md?.price_change_percentage_24h === 'number' && Number.isFinite(md.price_change_percentage_24h)
        ? md.price_change_percentage_24h
        : null
    let priceChangePct1h: number | null = null
    if (typeof md?.price_change_percentage_1h === 'number' && Number.isFinite(md.price_change_percentage_1h)) {
      priceChangePct1h = md.price_change_percentage_1h
    } else if (
      md?.price_change_percentage_1h_in_currency &&
      typeof md.price_change_percentage_1h_in_currency === 'object'
    ) {
      const u = md.price_change_percentage_1h_in_currency.usd
      if (typeof u === 'number' && Number.isFinite(u)) {priceChangePct1h = u}
    }
    if (price == null && priceChangePct24h == null && priceChangePct1h == null) {return null}
    return { price, priceChangePct24h, priceChangePct1h }
  } catch {
    return null
  }
}

function ensureChainName(token: Record<string, unknown>, chainId: number): string {
  const c = token.chain
  if (typeof c === 'string' && c.length > 0) {return c.toUpperCase()}
  const rev: Record<number, string> = {
    1: 'ETHEREUM',
    137: 'POLYGON',
    42161: 'ARBITRUM',
    8453: 'BASE',
    10: 'OPTIMISM',
    56: 'BNB',
    43114: 'AVALANCHE',
    42220: 'CELO',
    81457: 'BLAST',
    324: 'ZKSYNC',
  }
  return rev[chainId] ?? 'ETHEREUM'
}

function setAmount(
  market: Record<string, unknown>,
  field: 'price' | 'volume' | 'volume24H' | 'totalValueLocked',
  chainId: number,
  addrLower: string,
  value: number
): void {
  const idMap = {
    price: 'price',
    volume: 'volume',
    volume24H: 'volume24H',
    totalValueLocked: 'totalValueLocked',
  } as const
  const suffix = idMap[field]
  const id = `${chainId}:${addrLower}:${suffix}`
  const cur = market[field] as Record<string, unknown> | undefined
  if (!cur || typeof cur !== 'object') {
    market[field] = { __typename: 'Amount', id, value, currency: 'USD' }
  } else {
    cur.value = value
    if (!cur.id) {cur.id = id}
    if (!cur.__typename) {cur.__typename = 'Amount'}
    if (!cur.currency) {cur.currency = 'USD'}
  }
}

function setPercentAmount(
  market: Record<string, unknown>,
  field: 'pricePercentChange' | 'pricePercentChange24H' | 'pricePercentChange1Hour',
  chainId: number,
  addrLower: string,
  value: number
): void {
  const id = `${chainId}:${addrLower}:${field}`
  const cur = market[field] as Record<string, unknown> | undefined
  if (!cur || typeof cur !== 'object') {
    market[field] = { __typename: 'Amount', id, value, currency: 'USD' }
  } else {
    cur.value = value
    if (!cur.id) {cur.id = id}
    if (!cur.__typename) {cur.__typename = 'Amount'}
    if (!cur.currency) {cur.currency = 'USD'}
  }
}

async function run(): Promise<void> {
  const concurrency = Math.min(
    16,
    Math.max(1, parseInt(process.env.ENRICH_MARKET_CONCURRENCY ?? '4', 10) || 4)
  )
  const maxN = process.env.ENRICH_MARKET_MAX ? parseInt(process.env.ENRICH_MARKET_MAX, 10) : undefined

  if (!fs.existsSync(LOCAL_TOKENS_PATH)) {
    console.error('❌ localTokens.json 不存在')
    process.exit(1)
  }

  const raw = fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
  const tokens = JSON.parse(raw) as Record<string, unknown>[]
  if (!Array.isArray(tokens)) {
    console.error('❌ localTokens.json 须为数组')
    process.exit(1)
  }

  let pools: unknown[] = []
  if (fs.existsSync(LOCAL_POOLS_PATH)) {
    try {
      pools = JSON.parse(fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')) as unknown[]
    } catch {
      pools = []
    }
  }
  const poolAgg = buildPoolAggByToken(pools)

  let histPrice: Record<string, Record<string, HistPricePoint[]>> | null = null
  let histVol: Record<string, Record<string, Array<{ value?: number; price?: number }>>> | null = null
  let histTvl: Record<string, Record<string, Array<{ value?: number; price?: number }>>> | null = null
  try {
    if (fs.existsSync(HIST_PRICE_PATH)) {
      histPrice = JSON.parse(fs.readFileSync(HIST_PRICE_PATH, 'utf-8'))
    }
  } catch {
    histPrice = null
  }
  try {
    if (fs.existsSync(HIST_VOLUME_PATH)) {
      histVol = JSON.parse(fs.readFileSync(HIST_VOLUME_PATH, 'utf-8'))
    }
  } catch {
    histVol = null
  }
  try {
    if (fs.existsSync(HIST_TVL_PATH)) {
      histTvl = JSON.parse(fs.readFileSync(HIST_TVL_PATH, 'utf-8'))
    }
  } catch {
    histTvl = null
  }

  type Job = { token: Record<string, unknown>; chainId: number; addr: string; chainName: string; subgraphKey: string | null }
  const jobs: Job[] = []
  for (const t of tokens) {
    if (!t || typeof t !== 'object') {continue}
    const chainId = t.chainId
    const addr = typeof t.address === 'string' ? t.address.trim().toLowerCase() : ''
    if (typeof chainId !== 'number' || !/^0x[a-f0-9]{40}$/.test(addr)) {continue}

    const market = (t.market ?? {}) as Record<string, unknown>
    const needPrice =
      needsFillAmount(t.price as number) ||
      needsFillAmount((market.price as { value?: number } | undefined)?.value)
    const needVol =
      needsFillAmount((market.volume as { value?: number } | undefined)?.value) ||
      needsFillAmount((market.volume24H as { value?: number } | undefined)?.value)
    const needTvl = needsFillAmount((market.totalValueLocked as { value?: number } | undefined)?.value)
    const needPct24 =
      needsFillPercentField(market, 'pricePercentChange24H') ||
      needsFillPercentField(market, 'pricePercentChange')
    const needPct1h =
      needsFillPercentField(market, 'pricePercentChange1Hour') || needsFillTopLevelNumberField(t, 'priceChange1h')

    if (!needPrice && !needVol && !needTvl && !needPct24 && !needPct1h) {continue}

    const chainName = ensureChainName(t, chainId)
    const sk = CHAIN_ID_TO_SUBGRAPH_CHAIN[chainId]
    const subgraphKey = sk ?? null
    jobs.push({ token: t, chainId, addr, chainName, subgraphKey })
  }

  const toRun = maxN != null && Number.isFinite(maxN) ? jobs.slice(0, maxN) : jobs
  console.log(
    `🚀 enrichLocalTokensMarketFromSources: 待处理 ${toRun.length} 条（共 ${jobs.length} 条需补齐价/量/TVL/涨跌幅）, subgraph 并发=${concurrency}`
  )
  if (process.env.ENABLE_COINGECKO_PRICE_API === 'true') {
    console.log('   CoinGecko 价格与涨跌幅: 已启用')
  }

  let tokensTouched = 0
  let fieldWrites = 0

  async function processOne(job: Job): Promise<void> {
    const { token, chainId, addr, chainName, subgraphKey } = job
    let market = token.market as Record<string, unknown> | undefined
    if (!market || typeof market !== 'object') {
      market = {}
      token.market = market
    }
    const m = market as Record<string, unknown>
    const needPrice =
      needsFillAmount(token.price as number) || needsFillAmount((m.price as { value?: number })?.value)
    const needVol =
      needsFillAmount((m.volume as { value?: number })?.value) ||
      needsFillAmount((m.volume24H as { value?: number })?.value)
    const needTvl = needsFillAmount((m.totalValueLocked as { value?: number })?.value)
    const needPct24 =
      needsFillPercentField(m, 'pricePercentChange24H') || needsFillPercentField(m, 'pricePercentChange')
    const needPct1h =
      needsFillPercentField(m, 'pricePercentChange1Hour') || needsFillTopLevelNumberField(token, 'priceChange1h')

    let sub: SubgraphMarket = {
      price: null,
      volumeUsd: null,
      tvlUsd: null,
      priceChangePct24h: null,
    }
    if (subgraphKey && (needPrice || needVol || needTvl || needPct24)) {
      sub = await fetchSubgraphMarket(subgraphKey, addr)
    }

    let cg: CoinGeckoTokenMarket | null = null
    if (process.env.ENABLE_COINGECKO_PRICE_API === 'true' && (needPrice || needPct24 || needPct1h)) {
      cg = await fetchCoinGeckoTokenMarket(chainName, addr)
    }

    let touched = false

    if (needPrice) {
      const p =
        sub.price ??
        cg?.price ??
        extractExplicitPoolPrice(chainId, addr, pools) ??
        latestHistoricalPoint(histPrice, chainId, addr, 'price')
      if (p != null) {
        token.price = p
        setAmount(m, 'price', chainId, addr, p)
        m.priceSource = m.priceSource ?? 'ENRICHED'
        fieldWrites += 2
        touched = true
      }
    }

    if (needVol) {
      const agg = poolAgg.get(`${chainId}:${addr}`)
      const v =
        sub.volumeUsd ??
        (agg && agg.volSum > 0 ? agg.volSum : null) ??
        latestHistoricalPoint(histVol, chainId, addr, 'value')
      if (v != null) {
        setAmount(m, 'volume', chainId, addr, v)
        setAmount(m, 'volume24H', chainId, addr, v)
        m.volumeUSD = {
          __typename: 'Amount',
          id: `${chainId}:${addr}:volumeUSD`,
          value: v,
          currency: 'USD',
        }
        fieldWrites += 3
        touched = true
      }
    }

    if (needTvl) {
      const agg = poolAgg.get(`${chainId}:${addr}`)
      const tvl =
        agg && agg.tvlHalfSum > 0
          ? agg.tvlHalfSum
          : sub.tvlUsd ?? latestHistoricalPoint(histTvl, chainId, addr, 'value')
      if (tvl != null && tvl > 0) {
        setAmount(m, 'totalValueLocked', chainId, addr, tvl)
        token.totalValueLockedUSD = tvl
        fieldWrites += 1
        touched = true
      }
    }

    if (needPct24) {
      const pct24 =
        cg?.priceChangePct24h ??
        sub.priceChangePct24h ??
        percentChangeFromHistoricalWindow(histPrice, chainId, addr, 86400)
      if (pct24 != null && Number.isFinite(pct24)) {
        if (needsFillPercentField(m, 'pricePercentChange24H')) {
          setPercentAmount(m, 'pricePercentChange24H', chainId, addr, pct24)
          fieldWrites += 1
          touched = true
        }
        if (needsFillPercentField(m, 'pricePercentChange')) {
          setPercentAmount(m, 'pricePercentChange', chainId, addr, pct24)
          fieldWrites += 1
          touched = true
        }
      }
    }

    if (needPct1h) {
      const pct1h =
        cg?.priceChangePct1h ?? percentChange1hFromGranularHistorical(histPrice, chainId, addr)
      if (pct1h != null && Number.isFinite(pct1h)) {
        if (needsFillPercentField(m, 'pricePercentChange1Hour')) {
          setPercentAmount(m, 'pricePercentChange1Hour', chainId, addr, pct1h)
          fieldWrites += 1
          touched = true
        }
        if (needsFillTopLevelNumberField(token, 'priceChange1h')) {
          token.priceChange1h = pct1h
          fieldWrites += 1
          touched = true
        }
      }
    }

    if (touched) {tokensTouched += 1}
  }

  for (let i = 0; i < toRun.length; i += concurrency) {
    const slice = toRun.slice(i, i + concurrency)
    await Promise.all(slice.map((j) => processOne(j)))
    if (i + concurrency < toRun.length) {
      await new Promise((r) => setTimeout(r, 150))
    }
  }

  if (tokensTouched > 0) {
    fs.writeFileSync(LOCAL_TOKENS_PATH, JSON.stringify(tokens, null, 2), 'utf-8')
    console.log(`✅ 已写回 ${LOCAL_TOKENS_PATH}`)
  } else {
    console.log(`ℹ️  无字段变更，跳过写回 ${LOCAL_TOKENS_PATH}`)
  }
  console.log(`   更新过的 token 条数: ${tokensTouched}`)
  console.log(`   字段写入次数（约）: ${fieldWrites}`)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
