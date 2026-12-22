import { existsSync, readFileSync, statSync } from 'fs'

import { ADDRESS_ZERO } from '@uniswap/router-sdk'
import { ChainId, Currency } from '@uniswap/sdk-core'

import { log } from '../../util/log'
import { ProviderConfig } from '../provider'

import { IV4SubgraphProvider, V4SubgraphPool } from './subgraph-provider'

/** Uniswap V3/V4 fee → default tick spacing (v3-sdk TICK_SPACINGS + DYNAMIC_FEE heuristic). */
const DEFAULT_TICK_SPACING_BY_FEE: Record<number, number> = {
  100: 1,
  200: 4,
  300: 6,
  400: 8,
  500: 10,
  2500: 50,
  3000: 60,
  10000: 200,
  /** DYNAMIC_FEE_FLAG */
  8388608: 60,
}

function toNum(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v
  }
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseFloat(v)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

function tokenMeta(raw: unknown): { id: string; symbol?: string; name?: string; decimals: string } | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const t = raw as {
    id?: unknown
    address?: unknown
    symbol?: unknown
    name?: unknown
    decimals?: unknown
  }
  let id: string | null = null
  if (typeof t.id === 'string' && t.id.trim() !== '') {
    const parts = t.id.split(':')
    const addr = parts.length > 1 ? parts[parts.length - 1] : t.id
    if (typeof addr === 'string' && addr.trim() !== '') {
      id = addr.toLowerCase()
    }
  } else if (typeof t.address === 'string' && t.address.trim() !== '') {
    id = t.address.toLowerCase()
  }
  if (!id) {
    return null
  }
  const decimals = t.decimals !== undefined && t.decimals !== null ? String(t.decimals) : '18'
  return {
    id,
    symbol: typeof t.symbol === 'string' ? t.symbol : undefined,
    name: typeof t.name === 'string' ? t.name : undefined,
    decimals,
  }
}

function resolveTickSpacing(feeTier: number, rawTick: unknown): string {
  if (rawTick !== undefined && rawTick !== null && String(rawTick).trim() !== '') {
    return String(rawTick)
  }
  const mapped = DEFAULT_TICK_SPACING_BY_FEE[feeTier]
  if (mapped !== undefined) {
    return String(mapped)
  }
  // Unknown / custom dynamic fees: SOR still needs a numeric tickSpacing for pool id / getPools.
  return '60'
}

function resolveHooks(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim() !== '') {
    return raw.toLowerCase()
  }
  if (raw && typeof raw === 'object' && 'address' in (raw as object)) {
    const addr = (raw as { address?: unknown }).address
    if (typeof addr === 'string' && addr.trim() !== '') {
      return addr.toLowerCase()
    }
  }
  return ADDRESS_ZERO
}

function padBytes32Id(idRaw: string): string | null {
  const hex = idRaw.trim().toLowerCase().replace(/^0x/, '')
  if (!/^[0-9a-f]+$/.test(hex) || hex.length === 0 || hex.length > 64) {
    return null
  }
  return `0x${hex.padStart(64, '0')}`
}

/**
 * Normalize Uniswap IPFS-style V4 pool JSON entries (and localPools-derived rows) to {@link V4SubgraphPool}.
 */
export function normalizeRawV4SubgraphPool(raw: unknown): V4SubgraphPool | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const p = raw as Record<string, unknown>
  const idRaw = typeof p.id === 'string' ? p.id : typeof p.poolId === 'string' ? p.poolId : null
  if (!idRaw) {
    return null
  }
  const id = padBytes32Id(idRaw)
  if (!id) {
    return null
  }
  const t0 = tokenMeta(p.token0)
  const t1 = tokenMeta(p.token1)
  if (!t0 || !t1) {
    return null
  }

  const feeRaw = p.feeTier ?? p.fee
  if (feeRaw === undefined || feeRaw === null) {
    return null
  }
  const feeTier = String(feeRaw)
  const feeNum = Number(feeRaw)
  const tickSpacing = resolveTickSpacing(Number.isFinite(feeNum) ? feeNum : 3000, p.tickSpacing)
  const hooks = resolveHooks(p.hooks ?? p.hook)
  const liquidity = p.liquidity !== undefined && p.liquidity !== null ? String(p.liquidity) : '0'

  const tvlUsdRaw = p.tvlUSD ?? p.totalValueLockedUSD
  const tvlEthRaw = p.tvlETH ?? p.totalValueLockedETH
  const tvlUSD =
    tvlUsdRaw && typeof tvlUsdRaw === 'object' && 'value' in (tvlUsdRaw as object)
      ? toNum((tvlUsdRaw as { value: unknown }).value, 0)
      : toNum(tvlUsdRaw, 0)
  const tvlETH =
    tvlEthRaw && typeof tvlEthRaw === 'object' && 'value' in (tvlEthRaw as object)
      ? toNum((tvlEthRaw as { value: unknown }).value, 0)
      : toNum(tvlEthRaw, tvlUSD > 0 ? tvlUSD / 2500 : 0)

  return {
    id,
    feeTier,
    tickSpacing,
    hooks,
    liquidity,
    token0: t0,
    token1: t1,
    tvlETH,
    tvlUSD,
  }
}

/**
 * Returns true if `filePath` is a readable regular file.
 */
export function isLocalV4PoolsJsonFile(filePath: string): boolean {
  try {
    return existsSync(filePath) && statSync(filePath).isFile()
  } catch {
    return false
  }
}

/**
 * Loads V4 pools from a local JSON file (offline / intranet / faster than IPFS).
 * File must be a JSON array of pool objects in the same family as Uniswap’s v4 pools IPFS dumps.
 *
 * Environment: `UNISWAP_V4_POOLS_JSON_PATH` is read by {@link AlphaRouter} when `localV4PoolsJsonPath` is not passed.
 */
export class LocalFileV4SubgraphProvider implements IV4SubgraphProvider {
  private loaded: V4SubgraphPool[] | null = null

  constructor(private readonly chainId: ChainId, private readonly filePath: string) {}

  private loadAll(): V4SubgraphPool[] {
    if (this.loaded) {
      return this.loaded
    }

    if (!isLocalV4PoolsJsonFile(this.filePath)) {
      throw new Error(`Local V4 pools file not found or not a file: ${this.filePath}`)
    }

    const text = readFileSync(this.filePath, 'utf8')
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) {
      throw new Error(`Local V4 pools JSON must be an array: ${this.filePath}`)
    }

    const pools: V4SubgraphPool[] = []
    for (const item of parsed) {
      const n = normalizeRawV4SubgraphPool(item)
      if (n) {
        pools.push(n)
      }
    }

    log.info(
      { filePath: this.filePath, chainId: this.chainId, count: pools.length },
      'LocalFileV4SubgraphProvider: loaded V4 pools from local JSON'
    )

    this.loaded = pools
    return this.loaded
  }

  public async getPools(
    _currencyIn?: Currency,
    _currencyOut?: Currency,
    _providerConfig?: ProviderConfig
  ): Promise<V4SubgraphPool[]> {
    return this.loadAll()
  }
}
