/**
 * Fetch per-pool historical volume (poolDayDatas / pairDayDatas) from subgraph
 * and write `historicalPoolVolume.json` + `historicalPoolPrice.json` for local-first GraphQL / consolidate.
 *
 * Format: { [chainId]: { [poolAddressLower]: [{ timestamp, value }] } }
 *
 * Usage (from backend/):
 *   yarn generate:pool-historical-volume-data
 *   yarn generate:pool-historical-volume-data --max-days=90 --limit=50
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { createChainApolloClient, getChainId } from '../graphql/client.js'
import {
  GET_POOL_DAY_DATA_QUERY,
  GET_V2_PAIR_DAY_DATA_QUERY,
  GET_V4_POOL_DAY_DATA_QUERY,
} from '../graphql/queries/poolQueries.js'
import { ProtocolVersion } from '../types/graphql.js'
import type { Chain } from '../types/chain.js'
import type { LocalPoolDataSource, HistoricalVolumeDataPointStructure, HistoricalPoolPriceDataPointStructure } from '../types/dataSource.types.js'
import { getLocalPools } from '../graphql/services/localDataService.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { CHAIN_ID_TO_CHAIN } from '../constants/chainAddresses.js'

const WEB_DATA_DIR = getBackendWebDir()
const OUTPUT_PATH = path.join(WEB_DATA_DIR, 'historicalPoolVolume.json')
const PRICE_OUTPUT_PATH = path.join(WEB_DATA_DIR, 'historicalPoolPrice.json')

const DEFAULT_MAX_DAYS = 90
const DEFAULT_BATCH_SIZE = 8
const DEFAULT_DELAY_MS = 1200

type PoolVolumeStore = Record<string, Record<string, HistoricalVolumeDataPointStructure[]>>
type PoolPriceStore = Record<string, Record<string, HistoricalPoolPriceDataPointStructure[]>>

type PoolDaySeries = {
  volume: HistoricalVolumeDataPointStructure[]
  price: HistoricalPoolPriceDataPointStructure[]
}

function parseArgs(argv: string[]): {
  maxDays: number
  limit: number
  dryRun: boolean
  chainId?: number
  poolAddress?: string
} {
  let maxDays = DEFAULT_MAX_DAYS
  let limit = Number.POSITIVE_INFINITY
  let dryRun = false
  let chainId: number | undefined
  let poolAddress: string | undefined
  for (const arg of argv) {
    if (arg.startsWith('--max-days=')) {
      const n = Number.parseInt(arg.split('=')[1] ?? '', 10)
      if (Number.isFinite(n) && n > 0) {maxDays = n}
    } else if (arg.startsWith('--limit=')) {
      const n = Number.parseInt(arg.split('=')[1] ?? '', 10)
      if (Number.isFinite(n) && n > 0) {limit = n}
    } else if (arg.startsWith('--chain-id=')) {
      const n = Number.parseInt(arg.split('=')[1] ?? '', 10)
      if (Number.isFinite(n) && n > 0) {chainId = n}
    } else if (arg.startsWith('--pool-address=')) {
      const addr = (arg.split('=')[1] ?? '').trim().toLowerCase()
      if (addr.length > 0) {poolAddress = addr}
    } else if (arg === '--dry-run') {
      dryRun = true
    }
  }
  return { maxDays, limit, dryRun, chainId, poolAddress }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function poolLookupAddress(pool: LocalPoolDataSource): string | null {
  const version = String(pool.protocolVersion ?? '').toUpperCase()
  const raw =
    version === 'V4'
      ? (pool.poolId ?? pool.id ?? pool.address)
      : (pool.address ?? pool.id)
  if (!raw || typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim().toLowerCase()
  return trimmed.length > 0 ? trimmed : null
}

function chainFromPool(pool: LocalPoolDataSource): Chain | null {
  if (pool.chain && typeof pool.chain === 'string') {
    return pool.chain as Chain
  }
  const chainId = pool.chainId
  if (chainId == null) {
    return null
  }
  const n = typeof chainId === 'number' ? chainId : Number.parseInt(String(chainId), 10)
  if (!Number.isFinite(n)) {
    return null
  }
  return (CHAIN_ID_TO_CHAIN as Record<number, Chain>)[n] ?? null
}

async function fetchPoolDaySeries(
  chain: Chain,
  protocolVersion: 'V2' | 'V3' | 'V4',
  poolId: string,
  maxDays: number,
): Promise<PoolDaySeries> {
  const client = createChainApolloClient(
    chain,
    protocolVersion === 'V2'
      ? ProtocolVersion.V2
      : protocolVersion === 'V4'
        ? ProtocolVersion.V4
        : ProtocolVersion.V3,
  )

  if (protocolVersion === 'V2') {
    const result = await client.query({
      query: GET_V2_PAIR_DAY_DATA_QUERY,
      variables: { pairId: poolId, days: maxDays },
      fetchPolicy: 'network-only',
    })
    const rows = result.data?.pairDayDatas ?? []
    const volume = rows
      .map((day: { date?: number | string; dailyVolumeUSD?: number | string } | null | undefined) => {
        const ts =
          day?.date != null
            ? typeof day.date === 'number'
              ? Math.floor(day.date)
              : Number.parseInt(String(day.date), 10)
            : 0
        const value = day?.dailyVolumeUSD != null ? Number(day.dailyVolumeUSD) : 0
        return { timestamp: ts, value: Number.isFinite(value) ? value : 0 }
      })
      .filter((p: HistoricalVolumeDataPointStructure) => p.timestamp > 0 && p.value >= 0)
      .sort((a: HistoricalVolumeDataPointStructure, b: HistoricalVolumeDataPointStructure) => a.timestamp - b.timestamp)
    const price = rows
      .map((day: { date?: number | string; token0Price?: number | string; token1Price?: number | string } | null | undefined) => {
        const ts =
          day?.date != null
            ? typeof day.date === 'number'
              ? Math.floor(day.date)
              : Number.parseInt(String(day.date), 10)
            : 0
        const token0Price = day?.token0Price != null ? Number(day.token0Price) : 0
        const token1Price = day?.token1Price != null ? Number(day.token1Price) : 0
        return {
          timestamp: ts,
          token0Price: Number.isFinite(token0Price) ? token0Price : 0,
          token1Price: Number.isFinite(token1Price) ? token1Price : 0,
        }
      })
      .filter(
        (p: HistoricalPoolPriceDataPointStructure) =>
          p.timestamp > 0 && (p.token0Price > 0 || p.token1Price > 0),
      )
      .sort(
        (a: HistoricalPoolPriceDataPointStructure, b: HistoricalPoolPriceDataPointStructure) =>
          a.timestamp - b.timestamp,
      )
    return { volume, price }
  }

  const query =
    protocolVersion === 'V4' ? GET_V4_POOL_DAY_DATA_QUERY : GET_POOL_DAY_DATA_QUERY
  const result = await client.query({
    query,
    variables: { poolId, days: maxDays },
    fetchPolicy: 'network-only',
  })
  const rows = result.data?.poolDayDatas ?? []
  const volume = rows
    .map((day: { date?: number | string; volumeUSD?: number | string } | null | undefined) => {
      const ts =
        day?.date != null
          ? typeof day.date === 'number'
            ? Math.floor(day.date)
            : Number.parseInt(String(day.date), 10)
          : 0
      const value = day?.volumeUSD != null ? Number(day.volumeUSD) : 0
      return { timestamp: ts, value: Number.isFinite(value) ? value : 0 }
    })
    .filter((p: HistoricalVolumeDataPointStructure) => p.timestamp > 0 && p.value >= 0)
    .sort((a: HistoricalVolumeDataPointStructure, b: HistoricalVolumeDataPointStructure) => a.timestamp - b.timestamp)
  const price = rows
    .map((day: { date?: number | string; token0Price?: number | string; token1Price?: number | string } | null | undefined) => {
      const ts =
        day?.date != null
          ? typeof day.date === 'number'
            ? Math.floor(day.date)
            : Number.parseInt(String(day.date), 10)
          : 0
      const token0Price = day?.token0Price != null ? Number(day.token0Price) : 0
      const token1Price = day?.token1Price != null ? Number(day.token1Price) : 0
      return {
        timestamp: ts,
        token0Price: Number.isFinite(token0Price) ? token0Price : 0,
        token1Price: Number.isFinite(token1Price) ? token1Price : 0,
      }
    })
    .filter(
      (p: HistoricalPoolPriceDataPointStructure) =>
        p.timestamp > 0 && (p.token0Price > 0 || p.token1Price > 0),
    )
    .sort(
      (a: HistoricalPoolPriceDataPointStructure, b: HistoricalPoolPriceDataPointStructure) =>
        a.timestamp - b.timestamp,
    )
  return { volume, price }
}

function loadExisting(): PoolVolumeStore {
  if (!fs.existsSync(OUTPUT_PATH)) {
    return {}
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf-8')) as PoolVolumeStore
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function loadExistingPrice(): PoolPriceStore {
  if (!fs.existsSync(PRICE_OUTPUT_PATH)) {
    return {}
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(PRICE_OUTPUT_PATH, 'utf-8')) as PoolPriceStore
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export async function generatePoolHistoricalVolumeData(argv: string[] = process.argv.slice(2)): Promise<void> {
  const { maxDays, limit, dryRun, chainId: chainIdFilter, poolAddress: poolAddressFilter } = parseArgs(argv)
  const pools = getLocalPools()
  const store = loadExisting()
  const priceStore = loadExistingPrice()

  const targets = pools
    .map((pool) => {
      const chain = chainFromPool(pool)
      const address = poolLookupAddress(pool)
      const version = String(pool.protocolVersion ?? '').toUpperCase()
      if (!chain || !address || (version !== 'V2' && version !== 'V3' && version !== 'V4')) {
        return null
      }
      const chainId = getChainId(chain)
      if (!chainId) {
        return null
      }
      if (chainIdFilter != null && chainId !== chainIdFilter) {
        return null
      }
      if (poolAddressFilter != null && address !== poolAddressFilter) {
        return null
      }
      return { pool, chain, chainId, address, version: version as 'V2' | 'V3' | 'V4' }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, Number.isFinite(limit) ? limit : undefined)

  console.log(
    `generatePoolHistoricalVolumeData: ${targets.length} pools (maxDays=${maxDays}, chainId=${chainIdFilter ?? 'all'}, dryRun=${dryRun})`,
  )

  let updated = 0
  let skipped = 0
  let errors = 0

  for (let i = 0; i < targets.length; i += DEFAULT_BATCH_SIZE) {
    const batch = targets.slice(i, i + DEFAULT_BATCH_SIZE)
    await Promise.all(
      batch.map(async ({ chain, chainId, address, version }) => {
        const chainKey = String(chainId)
        const existing = store[chainKey]?.[address]
        const existingPrice = priceStore[chainKey]?.[address]
        if (existing && existing.length >= 7 && existingPrice && existingPrice.length >= 7) {
          skipped++
          return
        }
        try {
          const { volume: points, price: pricePoints } = await fetchPoolDaySeries(chain, version, address, maxDays)
          if (points.length === 0 && pricePoints.length === 0) {
            skipped++
            return
          }
          if (!store[chainKey]) {
            store[chainKey] = {}
          }
          if (!priceStore[chainKey]) {
            priceStore[chainKey] = {}
          }
          if (points.length > 0) {
            store[chainKey]![address] = points
          }
          if (pricePoints.length > 0) {
            priceStore[chainKey]![address] = pricePoints
          }
          updated++
        } catch (error) {
          errors++
          console.warn(
            `  ⚠ ${chainKey}:${address} (${version})`,
            error instanceof Error ? error.message : String(error),
          )
        }
      }),
    )
    if (i + DEFAULT_BATCH_SIZE < targets.length) {
      await sleep(DEFAULT_DELAY_MS)
    }
  }

  console.log(`  ✓ updated=${updated} skipped=${skipped} errors=${errors}`)

  if (!dryRun) {
    fs.mkdirSync(WEB_DATA_DIR, { recursive: true })
    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(store, null, 2), 'utf-8')
    console.log(`  ✓ wrote ${OUTPUT_PATH}`)
    fs.writeFileSync(PRICE_OUTPUT_PATH, JSON.stringify(priceStore, null, 2), 'utf-8')
    console.log(`  ✓ wrote ${PRICE_OUTPUT_PATH}`)
  }
}

const isMain =
  process.argv[1] != null &&
  (import.meta.url === pathToFileURL(process.argv[1]).href ||
    process.argv[1].replace(/\\/g, '/').endsWith('generatePoolHistoricalVolumeData.ts'))

if (isMain) {
  generatePoolHistoricalVolumeData().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
