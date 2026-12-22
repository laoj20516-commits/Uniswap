import { existsSync, readFileSync, statSync } from 'fs'

import { ChainId, Token } from '@uniswap/sdk-core'

import { log } from '../../util/log'
import { ProviderConfig } from '../provider'

import { IV2SubgraphProvider, V2SubgraphPool } from './subgraph-provider'

/** Rough ETH/USD for reserveUSD when JSON has no reserveUSD (ranking hint only). */
const DEFAULT_ETH_USD_HEURISTIC = 2500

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

/**
 * Normalize Uniswap IPFS-style V2 pool JSON entries to {@link V2SubgraphPool}.
 * Supports the shape from `api.uniswap.org/v1/pools/v2/{network}.json` (id, token0/1, reserveETH, totalSupply, …).
 */
export function normalizeRawV2SubgraphPool(raw: unknown): V2SubgraphPool | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const p = raw as Record<string, unknown>
  const id = typeof p.id === 'string' ? p.id : null
  const t0 = p.token0 as { id?: string } | undefined
  const t1 = p.token1 as { id?: string } | undefined
  if (!id || !t0?.id || !t1?.id) {
    return null
  }
  const reserveETH = toNum(p.reserveETH ?? p.trackedReserveETH, 0)
  const supply = toNum(p.totalSupply, 0)
  const reserveUSD =
    p.reserveUSD !== undefined && p.reserveUSD !== null
      ? toNum(p.reserveUSD, reserveETH * DEFAULT_ETH_USD_HEURISTIC)
      : reserveETH * DEFAULT_ETH_USD_HEURISTIC

  return {
    id: id.toLowerCase(),
    token0: { id: t0.id.toLowerCase() },
    token1: { id: t1.id.toLowerCase() },
    supply,
    reserve: reserveETH,
    reserveUSD,
  }
}

/**
 * Returns true if `filePath` is a readable regular file.
 */
export function isLocalV2PoolsJsonFile(filePath: string): boolean {
  try {
    return existsSync(filePath) && statSync(filePath).isFile()
  } catch {
    return false
  }
}

/**
 * Loads V2 pools from a local JSON file (offline / intranet / faster than IPFS).
 * File must be a JSON array of pool objects in the same family as Uniswap’s v2 pools IPFS dumps.
 *
 * Environment: `UNISWAP_V2_POOLS_JSON_PATH` is read by {@link AlphaRouter} when `localV2PoolsJsonPath` is not passed.
 */
export class LocalFileV2SubgraphProvider implements IV2SubgraphProvider {
  private loaded: V2SubgraphPool[] | null = null

  constructor(
    private readonly chainId: ChainId,
    private readonly filePath: string
  ) {}

  private loadAll(): V2SubgraphPool[] {
    if (this.loaded) {
      return this.loaded
    }

    if (!isLocalV2PoolsJsonFile(this.filePath)) {
      throw new Error(`Local V2 pools file not found or not a file: ${this.filePath}`)
    }

    const text = readFileSync(this.filePath, 'utf8')
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) {
      throw new Error(`Local V2 pools JSON must be an array: ${this.filePath}`)
    }

    const pools: V2SubgraphPool[] = []
    for (const item of parsed) {
      const n = normalizeRawV2SubgraphPool(item)
      if (n) {
        pools.push(n)
      }
    }

    log.info(
      { filePath: this.filePath, chainId: this.chainId, count: pools.length },
      'LocalFileV2SubgraphProvider: loaded V2 pools from local JSON'
    )

    this.loaded = pools
    return this.loaded
  }

  public async getPools(
    _tokenIn?: Token,
    _tokenOut?: Token,
    _providerConfig?: ProviderConfig
  ): Promise<V2SubgraphPool[]> {
    return this.loadAll()
  }
}
