import { useMemo } from 'react'
import { usePoolSearchResultsToPoolOptions } from 'uniswap/src/components/lists/items/pools/usePoolSearchResultsToPoolOptions'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { ALL_NETWORKS_ARG } from 'uniswap/src/data/rest/base'
import { useExploreStatsQuery } from 'uniswap/src/data/rest/exploreStats'
import { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import {
  PoolSearchResultHydrated,
  SearchResultType,
} from 'uniswap/src/features/search/SearchResult'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'

type ExploreTokenLike = {
  address?: string
  symbol?: string
  name?: string
}

type ExplorePoolLike = {
  chain?: string
  id?: string
  protocolVersion?: string
  feeTier?: number
  hook?: string
  token0?: ExploreTokenLike
  token1?: ExploreTokenLike
  totalLiquidity?: unknown
  totalLiquidityPercentChange24h?: unknown
  volume1Day?: unknown
}

function amountToNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const n = Number(value)
    return Number.isFinite(n) ? n : undefined
  }
  if (value && typeof value === 'object' && 'value' in (value as Record<string, unknown>)) {
    return amountToNumber((value as Record<string, unknown>).value)
  }
  return undefined
}

function toProtocolVersion(value: unknown): ProtocolVersion | null {
  if (typeof value !== 'string') {
    return null
  }
  const v = value.toUpperCase()
  if (v === 'V2' || v === 'PROTOCOL_VERSION_V2') {
    return ProtocolVersion.V2
  }
  if (v === 'V3' || v === 'PROTOCOL_VERSION_V3') {
    return ProtocolVersion.V3
  }
  if (v === 'V4' || v === 'PROTOCOL_VERSION_V4') {
    return ProtocolVersion.V4
  }
  return null
}

function toChainId(value: unknown): UniverseChainId | null {
  if (typeof value !== 'string') {
    return null
  }
  return fromGraphQLChain(value) ?? null
}

function sanitizeAddress(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const v = value.trim()
  return v.length > 0 ? v : null
}

function sanitizeSymbol(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const v = value.trim()
  if (!v || v.length > 20 || /\s/.test(v) || /[\\/]/.test(v)) {
    return null
  }
  return v
}

function collectExplorePoolRowsFromStats(stats: Record<string, unknown>): ExplorePoolLike[] {
  return [
    ...(Array.isArray(stats.poolStats) ? (stats.poolStats as ExplorePoolLike[]) : []),
    ...(Array.isArray(stats.poolStatsV2) ? (stats.poolStatsV2 as ExplorePoolLike[]) : []),
    ...(Array.isArray(stats.poolStatsV3) ? (stats.poolStatsV3 as ExplorePoolLike[]) : []),
    ...(Array.isArray(stats.poolStatsV4) ? (stats.poolStatsV4 as ExplorePoolLike[]) : []),
  ]
}

type PoolRowBasics = {
  chainId: UniverseChainId
  poolId: string
  protocolVersion: ProtocolVersion
  token0Address: string
  token1Address: string
  token0Symbol: string
  token1Symbol: string
}

function readExplorePoolRowBasics(pool: ExplorePoolLike): PoolRowBasics | null {
  const chainId = toChainId(pool.chain)
  const poolId = sanitizeAddress(pool.id)
  const protocolVersion = toProtocolVersion(pool.protocolVersion)
  const token0Address = sanitizeAddress(pool.token0?.address)
  const token1Address = sanitizeAddress(pool.token1?.address)
  const token0Symbol = sanitizeSymbol(pool.token0?.symbol)
  const token1Symbol = sanitizeSymbol(pool.token1?.symbol)
  if (
    !chainId ||
    !poolId ||
    !protocolVersion ||
    !token0Address ||
    !token1Address ||
    !token0Symbol ||
    !token1Symbol
  ) {
    return null
  }
  return {
    chainId,
    poolId,
    protocolVersion,
    token0Address,
    token1Address,
    token0Symbol,
    token1Symbol,
  }
}

function resolveExplorePoolFeeTier(
  pool: ExplorePoolLike,
  protocolVersion: ProtocolVersion,
): number | null {
  if (typeof pool.feeTier === 'number' && Number.isFinite(pool.feeTier)) {
    return pool.feeTier
  }
  if (protocolVersion === ProtocolVersion.V2) {
    return 3000
  }
  return null
}

function explorePoolHaystackMatchesQuery(
  pool: ExplorePoolLike,
  poolId: string,
  query: string,
): boolean {
  if (!query) {
    return true
  }
  const haystack = [
    pool.token0?.symbol,
    pool.token1?.symbol,
    pool.token0?.name,
    pool.token1?.name,
    poolId,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(query)
}

function mapExplorePoolRowToHydrated(
  pool: ExplorePoolLike,
  query: string,
): PoolSearchResultHydrated | null {
  const base = readExplorePoolRowBasics(pool)
  if (!base) {
    return null
  }
  const feeTier = resolveExplorePoolFeeTier(pool, base.protocolVersion)
  if (feeTier === null) {
    return null
  }
  if (!explorePoolHaystackMatchesQuery(pool, base.poolId, query)) {
    return null
  }

  const hookAddress = sanitizeAddress(pool.hook)
  const tvlUSD = amountToNumber(pool.totalLiquidity)
  const volume24hUSD = amountToNumber(pool.volume1Day)
  const rawLiquidityChange24hPercent = amountToNumber(pool.totalLiquidityPercentChange24h)
  const liquidityChange24hPercent =
    rawLiquidityChange24hPercent !== undefined && Math.abs(rawLiquidityChange24hPercent) <= 1000
      ? rawLiquidityChange24hPercent
      : undefined
  const feeRate = feeTier / 1_000_000
  const rawApr24hPercent =
    tvlUSD && tvlUSD > 0 && volume24hUSD && volume24hUSD >= 0
      ? (volume24hUSD * feeRate * 365 * 100) / tvlUSD
      : undefined
  const apr24hPercent =
    rawApr24hPercent !== undefined && rawApr24hPercent <= 1000 ? rawApr24hPercent : undefined

  return {
    type: SearchResultType.Pool,
    chainId: base.chainId,
    poolId: base.poolId,
    protocolVersion: base.protocolVersion,
    feeTier,
    token0Symbol: base.token0Symbol,
    token1Symbol: base.token1Symbol,
    hookAddress: hookAddress?.startsWith('0x') ? (hookAddress as `0x${string}`) : undefined,
    token0CurrencyId: buildCurrencyId(base.chainId, base.token0Address),
    token1CurrencyId: buildCurrencyId(base.chainId, base.token1Address),
    tvlUSD,
    volume24hUSD,
    liquidityChange24hPercent,
    apr24hPercent,
  }
}

export function useTrendingPoolOptions({
  chainFilter,
  searchFilter,
  limit,
  /** When false, skips ExploreStats (no network); callers must disable when UI never consumes pool rows. */
  enabled = true,
}: {
  chainFilter: UniverseChainId | null
  searchFilter?: string | null
  limit: number
  enabled?: boolean
}): GqlResult<ReturnType<typeof usePoolSearchResultsToPoolOptions>> {
  const { data, isLoading, error, refetch } = useExploreStatsQuery(
    {
      chainId: chainFilter ? String(chainFilter) : ALL_NETWORKS_ARG,
    },
    enabled,
  )

  const query = (searchFilter ?? '').trim().toLowerCase()

  const poolSearchResults = useMemo((): PoolSearchResultHydrated[] => {
    const stats = data?.stats as Record<string, unknown> | undefined
    if (!stats) {
      return []
    }

    const rawPools = collectExplorePoolRowsFromStats(stats)
    const seen = new Set<string>()
    const results: PoolSearchResultHydrated[] = []

    for (const pool of rawPools) {
      const row = mapExplorePoolRowToHydrated(pool, query)
      if (!row) {
        continue
      }
      const dedupeKey = `${row.chainId}:${row.poolId}`
      if (seen.has(dedupeKey)) {
        continue
      }
      seen.add(dedupeKey)
      results.push(row)
      if (results.length >= limit) {
        break
      }
    }

    return results
  }, [data?.stats, limit, query])

  const poolOptions = usePoolSearchResultsToPoolOptions(poolSearchResults)

  return {
    data: poolOptions,
    loading: isLoading,
    error: error || undefined,
    refetch: refetch ?? ((): Promise<void> => Promise.resolve()),
  }
}
