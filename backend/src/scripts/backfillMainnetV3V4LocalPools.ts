/**
 * Backfill Ethereum mainnet V3/V4 top pools into backend/src/web/localPools.json from The Graph.
 * Pads V4 poolId to bytes32; copies tickSpacing / hooks / liquidity when the subgraph returns them.
 *
 * Usage (from backend/):
 *   yarn backfill:mainnet-v3-v4-local-pools
 *   yarn backfill:mainnet-v3-v4-local-pools -- --first=1000 --skip-write
 */
import fs from 'fs'
import path from 'path'

import '../config/env.js'
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'
import { getLogger } from '../utils/logger.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { normalizeV4PoolIdBytes32Loose } from '../utils/v4PoolIdBytes32.js'

loadRepoEnvDefaultsOnce()

const MAINNET_CHAIN_ID = 1
const CHAIN_ETHEREUM = 'ETHEREUM'
const LOCAL_POOLS_PATH = path.join(getBackendWebDir(), 'localPools.json')

function embedTheGraphApiKey(baseUrl: string): string {
  const apiKey = process.env.THEGRAPH_API_KEY?.trim()
  if (!apiKey) {
    return baseUrl
  }
  if (baseUrl.includes(`/api/${apiKey}/`)) {
    return baseUrl
  }
  if (baseUrl.includes('gateway.thegraph.com/api/subgraphs/')) {
    return baseUrl.replace(
      'https://gateway.thegraph.com/api/subgraphs/',
      `https://gateway.thegraph.com/api/${apiKey}/subgraphs/`,
    )
  }
  return baseUrl
}

/** Production USDC/WETH 0.01% — often missing when localPools is TVL-capped at 100. */
const KNOWN_MAINNET_V3_SEEDS: Array<{
  id: string
  feeTier: number
  token0: string
  token1: string
  symbol0: string
  symbol1: string
  decimals0: number
  decimals1: number
}> = [
  {
    id: '0xe0554a476a092703abdb3ef35c80e0d76d32939f',
    feeTier: 100,
    token0: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    token1: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    symbol0: 'USDC',
    symbol1: 'WETH',
    decimals0: 6,
    decimals1: 18,
  },
]

const V3_TOP_QUERY = `
query TopV3($first: Int!, $skip: Int!) {
  pools(
    first: $first
    skip: $skip
    orderBy: totalValueLockedUSD
    orderDirection: desc
    where: { totalValueLockedUSD_gt: "0" }
  ) {
    id
    feeTier
    liquidity
    sqrtPrice
    tick
    totalValueLockedUSD
    totalValueLockedETH
    volumeUSD
    txCount
    createdAtTimestamp
    token0Price
    token1Price
    token0 { id symbol name decimals }
    token1 { id symbol name decimals }
  }
}
`

const V4_TOP_QUERY = `
query TopV4($first: Int!, $skip: Int!) {
  pools(
    first: $first
    skip: $skip
    orderBy: totalValueLockedUSD
    orderDirection: desc
    where: { totalValueLockedUSD_gt: "0" }
  ) {
    id
    feeTier
    tickSpacing
    hooks
    liquidity
    sqrtPrice
    tick
    totalValueLockedUSD
    totalValueLockedETH
    volumeUSD
    txCount
    createdAtTimestamp
    token0Price
    token1Price
    token0 { id symbol name decimals }
    token1 { id symbol name decimals }
  }
}
`

function parseArgs(argv: string[]): { first: number; pageSize: number; skipWrite: boolean } {
  let first = 1000
  let pageSize = 200
  let skipWrite = false
  for (const a of argv) {
    if (a.startsWith('--first=')) {
      first = Math.max(1, Number(a.slice('--first='.length)) || first)
    } else if (a.startsWith('--page-size=')) {
      pageSize = Math.max(10, Math.min(1000, Number(a.slice('--page-size='.length)) || pageSize))
    } else if (a === '--skip-write') {
      skipWrite = true
    }
  }
  return { first, pageSize, skipWrite }
}

function tokenAddr(idOrAddr: string): string {
  const s = String(idOrAddr).toLowerCase()
  const parts = s.split(':')
  return parts.length > 1 ? parts[parts.length - 1]! : s
}

async function subgraphQuery<T>(url: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) {
    throw new Error(`Subgraph HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
  }
  const json = (await res.json()) as { data?: T; errors?: Array<{ message: string }> }
  if (json.errors?.length) {
    throw new Error(`Subgraph GraphQL: ${json.errors.map((e) => e.message).join(' | ')}`)
  }
  if (!json.data) {
    throw new Error('Subgraph returned empty data')
  }
  return json.data
}

async function fetchAllPages<TPool>(
  url: string,
  query: string,
  first: number,
  pageSize: number,
): Promise<TPool[]> {
  const out: TPool[] = []
  let skip = 0
  while (out.length < first) {
    const take = Math.min(pageSize, first - out.length)
    const data = await subgraphQuery<{ pools: TPool[] }>(url, query, { first: take, skip })
    const page = data.pools ?? []
    out.push(...page)
    if (page.length < take) {
      break
    }
    skip += page.length
  }
  return out
}

function amountUsd(id: string, value: number) {
  return {
    __typename: 'Amount' as const,
    id,
    value: Number.isFinite(value) ? value : 0,
    currency: 'USD' as const,
  }
}

function toV3Local(pool: Record<string, any>): Record<string, unknown> {
  const t0 = tokenAddr(pool.token0.id)
  const t1 = tokenAddr(pool.token1.id)
  const id = String(pool.id).toLowerCase()
  const tvl = parseFloat(String(pool.totalValueLockedUSD ?? '0')) || 0
  const now = Math.floor(Date.now() / 1000)
  return {
    context: {},
    id,
    address: id,
    chain: CHAIN_ETHEREUM,
    chainId: MAINNET_CHAIN_ID,
    protocolVersion: 'V3',
    feeTier: Number(pool.feeTier),
    token0: {
      __typename: 'Token',
      id: `${MAINNET_CHAIN_ID}:${t0}`,
      address: t0,
      chain: CHAIN_ETHEREUM,
      decimals: Number(pool.token0.decimals ?? 18),
      name: pool.token0.name || '',
      symbol: pool.token0.symbol || '',
      standard: 'ERC20',
    },
    token1: {
      __typename: 'Token',
      id: `${MAINNET_CHAIN_ID}:${t1}`,
      address: t1,
      chain: CHAIN_ETHEREUM,
      decimals: Number(pool.token1.decimals ?? 18),
      name: pool.token1.name || '',
      symbol: pool.token1.symbol || '',
      standard: 'ERC20',
    },
    token0Supply: pool.totalValueLockedToken0 || '0',
    token1Supply: pool.totalValueLockedToken1 || '0',
    totalLiquidity: String(pool.totalValueLockedUSD ?? '0'),
    token0Price: pool.token0Price != null ? parseFloat(String(pool.token0Price)) : undefined,
    token1Price: pool.token1Price != null ? parseFloat(String(pool.token1Price)) : undefined,
    txCount: pool.txCount || 0,
    volumeUSD: amountUsd(`${id}_volumeUSD`, parseFloat(String(pool.volumeUSD ?? '0')) || 0),
    totalValueLockedUSD: amountUsd(`${id}_tvlUSD`, tvl),
    createdAt: Number(pool.createdAtTimestamp) || now,
    createdAtTimestamp: Number(pool.createdAtTimestamp) || now,
    updatedAt: now,
    ...(pool.liquidity != null ? { liquidity: String(pool.liquidity) } : {}),
    ...(pool.sqrtPrice != null ? { sqrtPrice: String(pool.sqrtPrice) } : {}),
    ...(pool.tick != null ? { tick: Number(pool.tick) } : {}),
  }
}

function toV4Local(pool: Record<string, any>): Record<string, unknown> | null {
  const padded = normalizeV4PoolIdBytes32Loose(String(pool.id))
  if (!padded) {
    return null
  }
  const t0 = tokenAddr(pool.token0.id)
  const t1 = tokenAddr(pool.token1.id)
  const tvl = parseFloat(String(pool.totalValueLockedUSD ?? '0')) || 0
  const now = Math.floor(Date.now() / 1000)
  const hooksRaw = pool.hooks
  let hook: { id: string; address: string; __typename: 'V4PoolHook' } | null = null
  if (typeof hooksRaw === 'string' && /^0x[a-f0-9]{40}$/i.test(hooksRaw.trim())) {
    const addr = hooksRaw.trim().toLowerCase()
    if (addr !== '0x0000000000000000000000000000000000000000') {
      hook = { id: addr, address: addr, __typename: 'V4PoolHook' }
    }
  }
  return {
    context: {},
    id: padded,
    poolId: padded,
    chain: CHAIN_ETHEREUM,
    chainId: MAINNET_CHAIN_ID,
    protocolVersion: 'V4',
    feeTier: Number(pool.feeTier),
    hook,
    tickSpacing: pool.tickSpacing != null ? String(pool.tickSpacing) : undefined,
    token0: {
      __typename: 'Token',
      id: `${MAINNET_CHAIN_ID}:${t0}`,
      address: t0,
      chain: CHAIN_ETHEREUM,
      decimals: Number(pool.token0.decimals ?? 18),
      name: pool.token0.name || '',
      symbol: pool.token0.symbol || '',
      standard: 'ERC20',
    },
    token1: {
      __typename: 'Token',
      id: `${MAINNET_CHAIN_ID}:${t1}`,
      address: t1,
      chain: CHAIN_ETHEREUM,
      decimals: Number(pool.token1.decimals ?? 18),
      name: pool.token1.name || '',
      symbol: pool.token1.symbol || '',
      standard: 'ERC20',
    },
    token0Supply: pool.totalValueLockedToken0 || '0',
    token1Supply: pool.totalValueLockedToken1 || '0',
    totalLiquidity: String(pool.totalValueLockedUSD ?? '0'),
    token0Price: pool.token0Price != null ? parseFloat(String(pool.token0Price)) : undefined,
    token1Price: pool.token1Price != null ? parseFloat(String(pool.token1Price)) : undefined,
    txCount: pool.txCount || 0,
    volumeUSD: amountUsd(`${padded}_volumeUSD`, parseFloat(String(pool.volumeUSD ?? '0')) || 0),
    totalValueLockedUSD: amountUsd(`${padded}_tvlUSD`, tvl),
    createdAt: Number(pool.createdAtTimestamp) || now,
    createdAtTimestamp: Number(pool.createdAtTimestamp) || now,
    updatedAt: now,
    ...(pool.liquidity != null ? { liquidity: String(pool.liquidity) } : {}),
    ...(pool.sqrtPrice != null ? { sqrtPrice: String(pool.sqrtPrice) } : {}),
    ...(pool.tick != null ? { tick: Number(pool.tick) } : {}),
  }
}

function seedKnownV3(): Record<string, unknown>[] {
  const now = Math.floor(Date.now() / 1000)
  return KNOWN_MAINNET_V3_SEEDS.map((s) => ({
    context: {},
    id: s.id,
    address: s.id,
    chain: CHAIN_ETHEREUM,
    chainId: MAINNET_CHAIN_ID,
    protocolVersion: 'V3',
    feeTier: s.feeTier,
    token0: {
      __typename: 'Token',
      id: `${MAINNET_CHAIN_ID}:${s.token0}`,
      address: s.token0,
      chain: CHAIN_ETHEREUM,
      decimals: s.decimals0,
      name: s.symbol0,
      symbol: s.symbol0,
      standard: 'ERC20',
    },
    token1: {
      __typename: 'Token',
      id: `${MAINNET_CHAIN_ID}:${s.token1}`,
      address: s.token1,
      chain: CHAIN_ETHEREUM,
      decimals: s.decimals1,
      name: s.symbol1,
      symbol: s.symbol1,
      standard: 'ERC20',
    },
    token0Supply: '0',
    token1Supply: '0',
    totalLiquidity: '0',
    txCount: 0,
    volumeUSD: amountUsd(`${s.id}_volumeUSD`, 0),
    totalValueLockedUSD: amountUsd(`${s.id}_tvlUSD`, 0),
    createdAt: now,
    createdAtTimestamp: now,
    updatedAt: now,
  }))
}

function poolKey(p: Record<string, unknown>): string {
  const ver = String(p.protocolVersion || '').toUpperCase()
  const chainId = Number(p.chainId)
  if (ver === 'V4') {
    const id = normalizeV4PoolIdBytes32Loose(String(p.poolId || p.id || '')) ?? String(p.id || '').toLowerCase()
    return `V4:${chainId}:${id}`
  }
  return `${ver}:${chainId}:${String(p.address || p.id || '').toLowerCase()}`
}

async function fetchAllPagesWithRetry<TPool>(
  url: string,
  query: string,
  first: number,
  pageSize: number,
  label: string,
  attempts = 3,
): Promise<TPool[]> {
  let lastErr: unknown
  for (let i = 1; i <= attempts; i++) {
    try {
      const pools = await fetchAllPages<TPool>(url, query, first, pageSize)
      getLogger().info(`${label}: fetched ${pools.length} (attempt ${i})`)
      return pools
    } catch (err) {
      lastErr = err
      getLogger().warn(`${label}: attempt ${i}/${attempts} failed: ${err instanceof Error ? err.message : String(err)}`)
      await new Promise((r) => setTimeout(r, 1500 * i))
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}

async function main(): Promise<void> {
  const { first, pageSize, skipWrite } = parseArgs(process.argv.slice(2))
  const log = getLogger()

  const v3Base =
    process.env.UNISWAP_V3_SUBGRAPH_URL?.trim() ||
    'https://gateway.thegraph.com/api/subgraphs/id/5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV'
  const v4Base =
    process.env.UNISWAP_V4_SUBGRAPH_URL?.trim() ||
    'https://gateway.thegraph.com/api/subgraphs/id/AdA6Ax3jtct69NnXfxNjWtPTe9gMtSEZx2tTQcT4VHu'
  const v3Url = embedTheGraphApiKey(v3Base)
  const v4Url = embedTheGraphApiKey(v4Base)

  log.info(`Backfill mainnet V3/V4 into localPools (first=${first}, pageSize=${pageSize})`)
  const v3Raw = await fetchAllPagesWithRetry<Record<string, any>>(v3Url, V3_TOP_QUERY, first, pageSize, 'V3')
  let v4Raw: Record<string, any>[] = []
  try {
    v4Raw = await fetchAllPagesWithRetry<Record<string, any>>(
      v4Url,
      V4_TOP_QUERY,
      Math.min(first, 400),
      Math.min(pageSize, 100),
      'V4',
      4,
    )
  } catch (err) {
    log.warn(`V4 backfill skipped after retries: ${err instanceof Error ? err.message : String(err)}`)
  }
  log.info(`Fetched subgraph pools: V3=${v3Raw.length}, V4=${v4Raw.length}`)

  const incoming: Record<string, unknown>[] = [
    ...v3Raw.map(toV3Local),
    ...v4Raw.map(toV4Local).filter((p): p is Record<string, unknown> => p != null),
    ...seedKnownV3(),
  ]

  if (!fs.existsSync(LOCAL_POOLS_PATH)) {
    throw new Error(`Missing ${LOCAL_POOLS_PATH}`)
  }
  const existing = JSON.parse(fs.readFileSync(LOCAL_POOLS_PATH, 'utf8')) as Record<string, unknown>[]
  if (!Array.isArray(existing)) {
    throw new Error('localPools.json must be an array')
  }

  const byKey = new Map<string, Record<string, unknown>>()
  for (const p of existing) {
    byKey.set(poolKey(p), p)
  }
  let inserted = 0
  let updated = 0
  for (const p of incoming) {
    const key = poolKey(p)
    const prev = byKey.get(key)
    if (!prev) {
      byKey.set(key, p)
      inserted++
      continue
    }
    // Prefer richer subgraph fields when present
    const merged = { ...prev, ...p }
    if (prev.ticks && Array.isArray(prev.ticks) && prev.ticks.length > 0 && !p.ticks) {
      merged.ticks = prev.ticks
    }
    byKey.set(key, merged)
    updated++
  }

  const next = [...byKey.values()]
  const mainnetV3 = next.filter((p) => p.protocolVersion === 'V3' && Number(p.chainId) === 1).length
  const mainnetV4 = next.filter((p) => p.protocolVersion === 'V4' && Number(p.chainId) === 1).length
  log.info(`Merge result: total=${next.length} (+${inserted} new, ~${updated} upserts), mainnet V3=${mainnetV3}, V4=${mainnetV4}`)

  if (skipWrite) {
    log.info('skip-write: not writing localPools.json')
    return
  }
  fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(next))
  log.info(`Wrote ${LOCAL_POOLS_PATH}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
