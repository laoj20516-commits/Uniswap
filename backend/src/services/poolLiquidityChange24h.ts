/**
 * Pool 24h liquidity % change: read from local pool rows or compute via subgraph day data.
 * Shared by exploreStatsService (runtime fallback) and backfillPoolLiquidityPercentChange24h (offline).
 */
import { getLogger } from '../utils/logger.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../types/graphql.js'
import { createChainApolloClient } from '../graphql/client.js'
import { getPoolIdToAddressMap } from '../graphql/services/localDataService.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import {
  GET_POOL_DAY_DATA_QUERY,
  GET_POOL_QUERY,
  GET_V2_PAIR_DAY_DATA_QUERY,
  GET_V2_PAIR_QUERY,
  GET_V4_POOL_DAY_DATA_QUERY,
  GET_V4_POOL_QUERY,
} from '../graphql/queries/poolQueries.js'
import type { Chain } from '../types/chain.js'
import type { LocalPoolData } from './exploreStatsService.types.js'
import { extractNumericValue } from './exploreStatsNumeric.js'

/** Minimal pool fields for 24h liquidity % change (runtime PoolStats or offline localPools row). */
export type PoolLiquidityChange24hInput = {
  protocolVersion: 'V2' | 'V3' | 'V4' | string
  chain: Chain
  address: string
  poolId?: string
  chainId?: number
  totalLiquidity?: { value?: unknown }
  totalLiquidityPercentChange24h?: { value?: unknown } | unknown
}

function normalizePoolId64(poolId: string): string | null {
  const t = poolId.trim().toLowerCase()
  if (/^0x[a-f0-9]{64}$/.test(t)) {
    return t
  }
  if (/^0x[a-f0-9]{62}$/.test(t)) {
    return '0x00' + t.slice(2)
  }
  return null
}

function extractSanitizedPoolAddress(
  addr: string | undefined | null,
  protocolVersion?: 'V2' | 'V3' | 'V4',
): string | null {
  if (!addr) {
    return null
  }
  const cleanAddr = addr.includes(':') ? addr.split(':').pop() || addr : addr
  return AddressValidator.sanitizePool(cleanAddr, protocolVersion) || AddressValidator.sanitize(cleanAddr)
}

/**
 * Subgraph lookup id: V4 → 64-char poolId; V2/V3 → 42-char address (resolve 64-char id via poolIdToAddress map).
 */
export function resolveSubgraphPoolLookupId(pool: PoolLiquidityChange24hInput): string | null {
  const protocol = pool.protocolVersion
  if (protocol === 'V4') {
    const v4Id =
      extractSanitizedPoolAddress(pool.poolId, 'V4') ||
      extractSanitizedPoolAddress(pool.address, 'V4')
    return v4Id ? v4Id.toLowerCase() : null
  }

  const idCandidate = pool.poolId || pool.address
  const id64 = idCandidate ? normalizePoolId64(idCandidate) : null
  if (id64 && pool.chainId != null) {
    const mapped = getPoolIdToAddressMap(pool.chainId)[id64]
    if (mapped && /^0x[a-f0-9]{40}$/i.test(mapped)) {
      return mapped.toLowerCase()
    }
  }

  const addr42 =
    extractSanitizedPoolAddress(pool.address, protocol as 'V2' | 'V3') ||
    extractSanitizedPoolAddress(pool.poolId, protocol as 'V2' | 'V3')
  if (addr42 && /^0x[a-f0-9]{40}$/i.test(addr42)) {
    return addr42.toLowerCase()
  }

  return null
}

export function buildPoolLiquidityChange24hInputFromLocalPool(
  localPool: LocalPoolData,
  chain: Chain,
  chainId: number,
): PoolLiquidityChange24hInput | null {
  const pv = localPool.protocolVersion
  if (pv !== 'V2' && pv !== 'V3' && pv !== 'V4') {
    return null
  }

  const tvlStr =
    extractNumericValue(localPool.totalLiquidity) ||
    extractNumericValue(localPool.totalValueLockedUSD) ||
    '0'

  const base = {
    chain,
    chainId,
    protocolVersion: pv,
    totalLiquidity: { value: tvlStr },
    totalLiquidityPercentChange24h: localPool.totalLiquidityPercentChange24h,
  }

  if (pv === 'V4') {
    const v4PoolId =
      extractSanitizedPoolAddress(localPool.poolId, 'V4') ||
      extractSanitizedPoolAddress(localPool.id, 'V4') ||
      extractSanitizedPoolAddress(localPool.address, 'V4')
    if (!v4PoolId) {
      return null
    }
    const addr42 =
      extractSanitizedPoolAddress(localPool.address, 'V3') ||
      extractSanitizedPoolAddress(typeof localPool.id === 'string' && localPool.id.includes(':') ? localPool.id.split(':')[1] : localPool.id, 'V3') ||
      v4PoolId.slice(0, 42)
    return {
      ...base,
      address: addr42,
      poolId: v4PoolId,
    }
  }

  const addr42 =
    extractSanitizedPoolAddress(localPool.address, pv) ||
    extractSanitizedPoolAddress(localPool.poolId, pv) ||
    extractSanitizedPoolAddress(
      typeof localPool.id === 'string' && localPool.id.includes(':') ? localPool.id.split(':')[1] : localPool.id,
      pv,
    )
  if (!addr42) {
    return null
  }

  const poolId64 = normalizePoolId64(localPool.poolId || localPool.id || '')
  return {
    ...base,
    address: addr42,
    ...(poolId64 ? { poolId: poolId64 } : {}),
  }
}

export function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (value && typeof value === 'object' && 'value' in (value as Record<string, unknown>)) {
    return parseFiniteNumber((value as Record<string, unknown>).value)
  }
  return null
}

export function parseLiquidityChange24hFromPool(pool: {
  totalLiquidityPercentChange24h?: { value?: unknown } | unknown
}): number | null {
  const raw = pool.totalLiquidityPercentChange24h
  if (raw != null && typeof raw === 'object' && 'value' in raw) {
    return parseFiniteNumber((raw as { value?: unknown }).value)
  }
  return parseFiniteNumber(raw)
}

export type PoolLiquidityChange24hComputeOptions = {
  /** When true, ignore existing local totalLiquidityPercentChange24h and query subgraph. */
  ignoreLocalField?: boolean
  /** On subgraph failure: 'zero' (Explore runtime) or 'null' (offline backfill — do not persist). */
  onSubgraphFailure?: 'zero' | 'null'
}

/**
 * Returns percent change, or null when onSubgraphFailure is 'null' and subgraph query fails.
 */
export async function calculatePoolLiquidityChange24hPercent(
  pool: PoolLiquidityChange24hInput,
  options: PoolLiquidityChange24hComputeOptions = {},
): Promise<number | null> {
  const onFailure = options.onSubgraphFailure ?? 'zero'
  if (!options.ignoreLocalField) {
    const fromPool = parseLiquidityChange24hFromPool(pool)
    if (fromPool !== null) {
      return fromPool
    }
  }

  const protocol = pool.protocolVersion
  const chain = pool.chain
  const poolId = resolveSubgraphPoolLookupId(pool)
  if (!poolId) {
    getLogger().debug('poolLiquidityChange24h: missing subgraph lookup id', {
      chain,
      protocol,
    })
    return onFailure === 'null' ? null : 0
  }

  const currentTvl = parseFiniteNumber(pool.totalLiquidity?.value) ?? 0

  try {
    if (protocol === 'V2') {
      const client = createChainApolloClient(chain, ProtocolVersionEnum.V2)
      const currentResult = await client.query({
        query: GET_V2_PAIR_QUERY,
        variables: { pairId: poolId },
        fetchPolicy: 'network-only',
      })
      const latestTvl =
        parseFiniteNumber((currentResult.data as { pair?: { reserveUSD?: unknown } } | undefined)?.pair?.reserveUSD) ??
        currentTvl
      const dayResult = await client.query({
        query: GET_V2_PAIR_DAY_DATA_QUERY,
        variables: { pairId: poolId, days: 2 },
        fetchPolicy: 'network-only',
      })
      const dayData = (dayResult.data as { pairDayDatas?: Array<{ reserveUSD?: unknown }> } | undefined)?.pairDayDatas ?? []
      const tvl24hAgo = dayData.length > 1 ? parseFiniteNumber(dayData[1]?.reserveUSD) ?? 0 : 0
      if (tvl24hAgo === 0) {
        return 0
      }
      const percent = ((latestTvl - tvl24hAgo) / tvl24hAgo) * 100
      return Number.isFinite(percent) ? percent : 0
    }

    if (protocol === 'V4') {
      const client = createChainApolloClient(chain, ProtocolVersionEnum.V4)
      const currentResult = await client.query({
        query: GET_V4_POOL_QUERY,
        variables: { poolId },
        fetchPolicy: 'network-only',
      })
      const latestTvl =
        parseFiniteNumber(
          (currentResult.data as { pool?: { totalValueLockedUSD?: unknown } } | undefined)?.pool?.totalValueLockedUSD,
        ) ?? currentTvl
      const dayResult = await client.query({
        query: GET_V4_POOL_DAY_DATA_QUERY,
        variables: { poolId, days: 2 },
        fetchPolicy: 'network-only',
      })
      const dayData = (dayResult.data as { poolDayDatas?: Array<{ tvlUSD?: unknown }> } | undefined)?.poolDayDatas ?? []
      const tvl24hAgo = dayData.length > 1 ? parseFiniteNumber(dayData[1]?.tvlUSD) ?? 0 : 0
      if (tvl24hAgo === 0) {
        return 0
      }
      const percent = ((latestTvl - tvl24hAgo) / tvl24hAgo) * 100
      return Number.isFinite(percent) ? percent : 0
    }

    const client = createChainApolloClient(chain, ProtocolVersionEnum.V3)
    const currentResult = await client.query({
      query: GET_POOL_QUERY,
      variables: { poolId },
      fetchPolicy: 'network-only',
    })
    const latestTvl =
      parseFiniteNumber(
        (currentResult.data as { pool?: { totalValueLockedUSD?: unknown } } | undefined)?.pool?.totalValueLockedUSD,
      ) ?? currentTvl
    const dayResult = await client.query({
      query: GET_POOL_DAY_DATA_QUERY,
      variables: { poolId, days: 2 },
      fetchPolicy: 'network-only',
    })
    const dayData = (dayResult.data as { poolDayDatas?: Array<{ tvlUSD?: unknown }> } | undefined)?.poolDayDatas ?? []
    const tvl24hAgo = dayData.length > 1 ? parseFiniteNumber(dayData[1]?.tvlUSD) ?? 0 : 0
    if (tvl24hAgo === 0) {
      return 0
    }
    const percent = ((latestTvl - tvl24hAgo) / tvl24hAgo) * 100
    return Number.isFinite(percent) ? percent : 0
  } catch (error) {
    getLogger().warn('poolLiquidityChange24h: subgraph compute failed', {
      chain: chain as Chain,
      poolId,
      protocol,
      error: error instanceof Error ? error.message : String(error),
    })
    return onFailure === 'null' ? null : 0
  }
}
