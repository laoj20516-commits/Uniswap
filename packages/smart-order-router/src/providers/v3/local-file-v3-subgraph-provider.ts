import { existsSync, readFileSync, statSync } from 'fs'

import { ChainId, Token } from '@uniswap/sdk-core'

import { log } from '../../util/log'
import { ProviderConfig } from '../provider'

import { IV3SubgraphProvider, V3SubgraphPool } from './subgraph-provider'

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

function tokenId(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const t = raw as { id?: unknown; address?: unknown }
  if (typeof t.id === 'string' && t.id.trim() !== '') {
    // GraphQL-style `chainId:0x…` → keep address segment when present
    const parts = t.id.split(':')
    const addr = parts.length > 1 ? parts[parts.length - 1] : t.id
    if (typeof addr === 'string' && addr.trim() !== '') {
      return addr.toLowerCase()
    }
  }
  if (typeof t.address === 'string' && t.address.trim() !== '') {
    return t.address.toLowerCase()
  }
  return null
}

/**
 * Normalize Uniswap IPFS-style V3 pool JSON entries (and localPools-derived rows) to {@link V3SubgraphPool}.
 * Supports `api.uniswap.org/v1/pools/v3/{network}.json` shape and GraphQL Amount wrappers for TVL.
 */
export function normalizeRawV3SubgraphPool(raw: unknown): V3SubgraphPool | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const p = raw as Record<string, unknown>
  const idRaw = typeof p.id === 'string' ? p.id : typeof p.address === 'string' ? p.address : null
  if (!idRaw) {
    return null
  }
  const t0 = tokenId(p.token0)
  const t1 = tokenId(p.token1)
  if (!t0 || !t1) {
    return null
  }

  const feeTier =
    p.feeTier !== undefined && p.feeTier !== null
      ? String(p.feeTier)
      : p.fee !== undefined && p.fee !== null
      ? String(p.fee)
      : null
  if (feeTier === null) {
    return null
  }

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
    id: idRaw.toLowerCase(),
    feeTier,
    liquidity,
    token0: { id: t0 },
    token1: { id: t1 },
    tvlETH,
    tvlUSD,
  }
}

/**
 * Returns true if `filePath` is a readable regular file.
 */
export function isLocalV3PoolsJsonFile(filePath: string): boolean {
  try {
    return existsSync(filePath) && statSync(filePath).isFile()
  } catch {
    return false
  }
}

/**
 * Loads V3 pools from a local JSON file (offline / intranet / faster than IPFS).
 * File must be a JSON array of pool objects in the same family as Uniswap’s v3 pools IPFS dumps.
 *
 * Environment: `UNISWAP_V3_POOLS_JSON_PATH` is read by {@link AlphaRouter} when `localV3PoolsJsonPath` is not passed.
 */
export class LocalFileV3SubgraphProvider implements IV3SubgraphProvider {
  private loaded: V3SubgraphPool[] | null = null

  constructor(private readonly chainId: ChainId, private readonly filePath: string) {}

  private loadAll(): V3SubgraphPool[] {
    if (this.loaded) {
      return this.loaded
    }

    if (!isLocalV3PoolsJsonFile(this.filePath)) {
      throw new Error(`Local V3 pools file not found or not a file: ${this.filePath}`)
    }

    const text = readFileSync(this.filePath, 'utf8')
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) {
      throw new Error(`Local V3 pools JSON must be an array: ${this.filePath}`)
    }

    const pools: V3SubgraphPool[] = []
    for (const item of parsed) {
      const n = normalizeRawV3SubgraphPool(item)
      if (n) {
        pools.push(n)
      }
    }

    log.info(
      { filePath: this.filePath, chainId: this.chainId, count: pools.length },
      'LocalFileV3SubgraphProvider: loaded V3 pools from local JSON'
    )

    this.loaded = pools
    return this.loaded
  }

  public async getPools(
    _tokenIn?: Token,
    _tokenOut?: Token,
    _providerConfig?: ProviderConfig
  ): Promise<V3SubgraphPool[]> {
    return this.loadAll()
  }
}
