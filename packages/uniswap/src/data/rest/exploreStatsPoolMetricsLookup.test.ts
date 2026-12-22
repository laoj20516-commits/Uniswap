import {
  Chain,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  buildPoolMetricsLookupFromExploreStats,
  mapExplorePoolRowToHydratedSearchResult,
  mergePoolOptionsWithExploreMetrics,
  type ExplorePoolMetrics,
} from 'uniswap/src/data/rest/exploreStatsPoolMetricsLookup'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'

/** ExploreStats `stats` pool row shape (Connect/gRPC explore service), as plain JSON-like objects — no mocks. */
function v2PoolRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    chain: Chain.Base,
    id: '0xdddddddddddddddddddddddddddddddddddddddd',
    protocolVersion: 'V2',
    token0: { address: '0x1010101010101010101010101010101010101010', symbol: 'VB0', name: 'v0' },
    token1: { address: '0x2020202020202020202020202020202020202020', symbol: 'VB1', name: 'v1' },
    totalLiquidity: 200,
    volume1Day: 5,
    ...overrides,
  }
}

function v3PoolRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    chain: Chain.Ethereum,
    id: '0xAbCdef0123456789abcdef0123456789abcdef12',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: {
      address: '0x1111111111111111111111111111111111111111',
      symbol: 'TKNA',
      name: 'Token A',
    },
    token1: {
      address: '0x2222222222222222222222222222222222222222',
      symbol: 'TKNB',
      name: 'Token B',
    },
    totalLiquidity: 1_000_000,
    volume1Day: 10_000,
    totalLiquidityPercentChange24h: 1.25,
    ...overrides,
  }
}

describe('buildPoolMetricsLookupFromExploreStats', () => {
  it('returns an empty Map when stats is undefined', () => {
    expect(buildPoolMetricsLookupFromExploreStats(undefined).size).toBe(0)
  })

  it('returns an empty Map when no pool* arrays are present', () => {
    expect(buildPoolMetricsLookupFromExploreStats({ tokens: [] }).size).toBe(0)
  })

  it('returns an empty Map when only poolStatsV2 is present but empty', () => {
    expect(buildPoolMetricsLookupFromExploreStats({ poolStatsV2: [] }).size).toBe(0)
  })

  it('indexes V2-only stats when only poolStatsV2 is populated (implicit fee 3000)', () => {
    const poolId = '0xcccccccccccccccccccccccccccccccccccccccc'
    const tvlUSD = 5000
    const volume24hUSD = 100
    const implicitFeeTier = 3000
    const feeRate = implicitFeeTier / 1_000_000
    const expectedApr = (volume24hUSD * feeRate * 365 * 100) / tvlUSD

    const stats: Record<string, unknown> = {
      poolStatsV2: [
        {
          chain: Chain.Polygon,
          id: poolId,
          protocolVersion: 'V2',
          token0: { address: '0xaa', symbol: 'X', name: 'x' },
          token1: { address: '0xbb', symbol: 'Y', name: 'y' },
          totalLiquidity: tvlUSD,
          volume1Day: volume24hUSD,
        },
      ],
    }

    const map = buildPoolMetricsLookupFromExploreStats(stats)
    const key = `${UniverseChainId.Polygon}:${poolId}`
    expect(map.size).toBe(1)
    const metrics = map.get(key)
    expect(metrics).toMatchObject({ tvlUSD, volume24hUSD })
    expect(metrics?.apr24hPercent).toBeCloseTo(expectedApr, 10)
  })

  it('ignores pool* keys that are not arrays', () => {
    expect(
      buildPoolMetricsLookupFromExploreStats({
        poolStatsV2: null,
        poolStatsV3: 'nope' as unknown,
        poolStats: { 0: v2PoolRow() } as unknown,
      }).size,
    ).toBe(0)
  })

  it('still collects valid arrays when another pool* key is a non-array', () => {
    const row = v2PoolRow()
    const stats: Record<string, unknown> = {
      poolStats: 'broken' as unknown,
      poolStatsV2: [row],
    }
    const map = buildPoolMetricsLookupFromExploreStats(stats)
    expect(map.size).toBe(1)
    expect(
      map.get(`${UniverseChainId.Base}:0xdddddddddddddddddddddddddddddddddddddddd`),
    ).toMatchObject({
      tvlUSD: 200,
      volume24hUSD: 5,
    })
  })

  it('aggregates poolStats, poolStatsV2, poolStatsV3, poolStatsV4 and keys by universe chain id + lowercased pool id', () => {
    const poolId = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const stats: Record<string, unknown> = {
      poolStats: [],
      poolStatsV2: [
        {
          chain: Chain.Base,
          id: poolId,
          protocolVersion: 'V2',
          token0: { address: '0x01', symbol: 'A', name: 'a' },
          token1: { address: '0x02', symbol: 'B', name: 'b' },
          totalLiquidity: 100,
          volume1Day: 0,
        },
      ],
      poolStatsV3: [v3PoolRow()],
      poolStatsV4: [
        {
          chain: Chain.Optimism,
          id: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
          protocolVersion: 'V4',
          feeTier: 500,
          token0: { address: '0x33', symbol: 'OA', name: 'oa' },
          token1: { address: '0x44', symbol: 'OB', name: 'ob' },
          totalLiquidity: 50,
          volume1Day: 10,
        },
      ],
    }

    const map = buildPoolMetricsLookupFromExploreStats(stats)

    expect(map.size).toBe(3)
    expect(map.get(`${UniverseChainId.Base}:${poolId}`)).toMatchObject({
      tvlUSD: 100,
      volume24hUSD: 0,
    })
    expect(
      map.get(`${UniverseChainId.Mainnet}:0xabcdef0123456789abcdef0123456789abcdef12`),
    ).toMatchObject({
      tvlUSD: 1_000_000,
      volume24hUSD: 10_000,
      liquidityChange24hPercent: 1.25,
    })
    expect(
      map.get(`${UniverseChainId.Optimism}:0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb`),
    ).toMatchObject({
      tvlUSD: 50,
      volume24hUSD: 10,
    })
  })

  it('keeps the first metrics entry when the same chain/pool id appears again (stable de-dupe)', () => {
    const row = v3PoolRow({ totalLiquidity: 999 })
    const stats: Record<string, unknown> = {
      poolStatsV3: [row, { ...row, totalLiquidity: 1 }],
    }
    const map = buildPoolMetricsLookupFromExploreStats(stats)
    const key = `${UniverseChainId.Mainnet}:0xabcdef0123456789abcdef0123456789abcdef12`
    expect(map.get(key)?.tvlUSD).toBe(999)
  })

  it('skips rows with invalid basics (missing token symbol)', () => {
    const stats: Record<string, unknown> = {
      poolStatsV3: [
        v3PoolRow({
          token1: {
            address: '0x2222222222222222222222222222222222222222',
            symbol: 'bad symbol',
            name: 'y',
          },
        }),
      ],
    }
    expect(buildPoolMetricsLookupFromExploreStats(stats).size).toBe(0)
  })

  it('accepts PROTOCOL_VERSION_* strings and numeric amounts from wrapped value objects', () => {
    const stats: Record<string, unknown> = {
      poolStatsV3: [
        v3PoolRow({
          protocolVersion: 'PROTOCOL_VERSION_V3',
          totalLiquidity: { value: '2000000' },
          volume1Day: { value: 5000 },
        }),
      ],
    }
    const map = buildPoolMetricsLookupFromExploreStats(stats)
    const key = `${UniverseChainId.Mainnet}:0xabcdef0123456789abcdef0123456789abcdef12`
    expect(map.get(key)).toMatchObject({
      tvlUSD: 2_000_000,
      volume24hUSD: 5000,
    })
  })

  it('drops liquidity 24h percent when magnitude is implausibly large (>1000)', () => {
    const stats: Record<string, unknown> = {
      poolStatsV3: [v3PoolRow({ totalLiquidityPercentChange24h: 5000 })],
    }
    const map = buildPoolMetricsLookupFromExploreStats(stats)
    const key = `${UniverseChainId.Mainnet}:0xabcdef0123456789abcdef0123456789abcdef12`
    expect(map.get(key)?.liquidityChange24hPercent).toBeUndefined()
  })

  it('computes APR consistent with fee tier and caps absurd APR (>1000%)', () => {
    const feeTier = 3000
    const tvlUSD = 1_000_000
    const volume24hUSD = 10_000
    const feeRate = feeTier / 1_000_000
    const expectedApr = (volume24hUSD * feeRate * 365 * 100) / tvlUSD

    const stats: Record<string, unknown> = {
      poolStatsV3: [v3PoolRow({ totalLiquidity: tvlUSD, volume1Day: volume24hUSD, feeTier })],
    }
    const metrics = buildPoolMetricsLookupFromExploreStats(stats).get(
      `${UniverseChainId.Mainnet}:0xabcdef0123456789abcdef0123456789abcdef12`,
    )
    expect(metrics?.apr24hPercent).toBeCloseTo(expectedApr, 10)

    const hugeVolStats: Record<string, unknown> = {
      poolStatsV3: [
        {
          ...v3PoolRow({ totalLiquidity: 100, volume1Day: 1e12 }),
          feeTier: 10_000,
        },
      ],
    }
    const huge = buildPoolMetricsLookupFromExploreStats(hugeVolStats).values().next().value as
      | { apr24hPercent?: number }
      | undefined
    expect(huge?.apr24hPercent).toBeUndefined()
  })

  it('skips rows with unknown GraphQL chain strings', () => {
    const stats: Record<string, unknown> = {
      poolStatsV2: [v2PoolRow({ chain: 'NOT_A_REAL_CHAIN' })],
    }
    expect(buildPoolMetricsLookupFromExploreStats(stats).size).toBe(0)
  })

  it('skips rows with unsupported protocolVersion strings', () => {
    const stats: Record<string, unknown> = {
      poolStatsV2: [v2PoolRow({ protocolVersion: 'V1' })],
    }
    expect(buildPoolMetricsLookupFromExploreStats(stats).size).toBe(0)
  })

  it('accepts lowercase v2 / v3 protocol labels', () => {
    const v2 = v2PoolRow({ protocolVersion: 'v2' })
    const v3 = v3PoolRow({ protocolVersion: 'v3' })
    const stats: Record<string, unknown> = {
      poolStatsV2: [v2],
      poolStatsV3: [v3],
    }
    const map = buildPoolMetricsLookupFromExploreStats(stats)
    expect(map.size).toBe(2)
    expect(
      map.get(`${UniverseChainId.Base}:0xdddddddddddddddddddddddddddddddddddddddd`)?.tvlUSD,
    ).toBe(200)
    expect(
      map.get(`${UniverseChainId.Mainnet}:0xabcdef0123456789abcdef0123456789abcdef12`)?.tvlUSD,
    ).toBe(1_000_000)
  })

  it('treats non-finite fee tier on V3 as missing (row omitted)', () => {
    const stats: Record<string, unknown> = {
      poolStatsV3: [
        v3PoolRow({ feeTier: Number.NaN }),
        v3PoolRow({ feeTier: Number.POSITIVE_INFINITY }),
      ],
    }
    expect(buildPoolMetricsLookupFromExploreStats(stats).size).toBe(0)
  })

  it('omits V3/V4 rows when fee tier cannot be resolved', () => {
    const base = v3PoolRow()
    const withoutFee = { ...base }
    delete withoutFee.feeTier
    const stats: Record<string, unknown> = {
      poolStatsV3: [{ ...withoutFee, protocolVersion: 'V3' }],
    }
    expect(buildPoolMetricsLookupFromExploreStats(stats).size).toBe(0)
  })
})

describe('mergePoolOptionsWithExploreMetrics', () => {
  it('fills only missing metric fields and matches explore keys case-insensitively on poolId', () => {
    const lookup = new Map([
      [
        `${UniverseChainId.Mainnet}:0xabc`,
        { tvlUSD: 100, volume24hUSD: 10, liquidityChange24hPercent: 2, apr24hPercent: 3 },
      ],
    ])
    const options: Array<
      { chainId: UniverseChainId; poolId: string } & Partial<ExplorePoolMetrics>
    > = [
      { chainId: UniverseChainId.Mainnet, poolId: '0xAbC', tvlUSD: 999 },
      { chainId: UniverseChainId.Mainnet, poolId: '0xdef', volume24hUSD: 1 },
    ]
    const merged = mergePoolOptionsWithExploreMetrics(options, lookup)
    expect(merged).toHaveLength(2)
    const first = merged[0]
    const second = merged[1]
    expect(first).toBeDefined()
    expect(second).toBeDefined()
    expect(first?.tvlUSD).toBe(999)
    expect(first?.volume24hUSD).toBe(10)
    expect(first?.liquidityChange24hPercent).toBe(2)
    expect(first?.apr24hPercent).toBe(3)
    expect(second?.tvlUSD).toBeUndefined()
    expect(second?.volume24hUSD).toBe(1)
  })

  it('preserves explicit zero values on options (does not treat 0 as missing)', () => {
    const lookup = new Map([[`${UniverseChainId.Base}:0xp`, { tvlUSD: 500 }]])
    const merged = mergePoolOptionsWithExploreMetrics(
      [{ chainId: UniverseChainId.Base, poolId: '0xP', tvlUSD: 0, volume24hUSD: undefined }],
      lookup,
    )
    expect(merged[0]?.tvlUSD).toBe(0)
    expect(merged[0]?.volume24hUSD).toBeUndefined()
  })
})

describe('mapExplorePoolRowToHydratedSearchResult', () => {
  it('returns hydrated pool search result when row is valid and query is empty', () => {
    const pool = v3PoolRow()
    const row = mapExplorePoolRowToHydratedSearchResult(pool, '')
    expect(row).not.toBeNull()
    expect(row?.type).toBe(SearchResultType.Pool)
    expect(row?.chainId).toBe(UniverseChainId.Mainnet)
    expect(row?.poolId).toBe('0xAbCdef0123456789abcdef0123456789abcdef12')
    expect(row?.protocolVersion).toBe(ProtocolVersion.V3)
    expect(row?.feeTier).toBe(3000)
    expect(row?.token0CurrencyId).toBe(
      buildCurrencyId(UniverseChainId.Mainnet, '0x1111111111111111111111111111111111111111'),
    )
    expect(row?.token1CurrencyId).toBe(
      buildCurrencyId(UniverseChainId.Mainnet, '0x2222222222222222222222222222222222222222'),
    )
    expect(row?.token0Symbol).toBe('TKNA')
    expect(row?.tvlUSD).toBe(1_000_000)
    expect(row?.liquidityChange24hPercent).toBe(1.25)
  })

  it('filters by search query against symbols names and pool id', () => {
    const pool = v3PoolRow()
    expect(mapExplorePoolRowToHydratedSearchResult(pool, 'TKNA')).not.toBeNull()
    expect(mapExplorePoolRowToHydratedSearchResult(pool, 'abcdef0123456789ab')).not.toBeNull()
    expect(mapExplorePoolRowToHydratedSearchResult(pool, 'ZZZ_NONMATCHING_QUERY_ZZZ')).toBeNull()
  })
})
