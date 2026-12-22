import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { exploreSearchStringAtom } from 'components/Tokens/state'
import {
  PoolSortFields,
  type PoolTableSortState,
  V2_BIPS,
  calculate1DVolOverTvl,
  calculateApr,
} from 'graphql/data/pools/useTopPools'
import { OrderDirection } from 'graphql/data/util'
import { Provider as JotaiProvider, createStore } from 'jotai'
import type { ReactNode } from 'react'
import {
  createExploreAmount,
  createExploreStatsResponse,
  createSamplePoolStats,
  createSampleTokenStats,
} from 'state/explore/exploreStatsTestFixtures'
import { useTopPools } from 'state/explore/topPools'
import { renderHook } from 'test-utils/renderHookUnit'

const defaultSort: PoolTableSortState = {
  sortBy: PoolSortFields.Volume24h,
  sortDirection: OrderDirection.Desc,
}

function renderTopPoolsHook(
  opts: {
    poolStats?: ReturnType<typeof createSamplePoolStats>[]
    poolStatsV2?: ReturnType<typeof createSamplePoolStats>[]
    poolStatsV3?: ReturnType<typeof createSamplePoolStats>[]
    protocol?: ProtocolVersion
    sortState?: PoolTableSortState
    search?: string
  } = {},
) {
  const store = createStore()
  if (opts.search) {
    store.set(exploreSearchStringAtom, opts.search)
  }
  const data = createExploreStatsResponse({
    poolStats: opts.poolStats,
    poolStatsV2: opts.poolStatsV2,
    poolStatsV3: opts.poolStatsV3,
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <JotaiProvider store={store}>{children}</JotaiProvider>
  )
  return renderHook(
    () =>
      useTopPools(
        { data, isLoading: false, isError: false },
        opts.sortState ?? defaultSort,
        opts.protocol,
      ),
    { wrapper },
  )
}

describe('useTopPools', () => {
  it('should map PoolStats to PoolStat with apr and volOverTvl from real volume/tvl fields', () => {
    const pool = createSamplePoolStats({
      volume1Day: createExploreAmount(24_000),
      totalLiquidity: createExploreAmount(1_200_000),
      feeTier: 3000,
    })
    const { result } = renderTopPoolsHook({ poolStats: [pool] })

    const row = result.current.topPools?.[0]
    expect(row).toBeDefined()
    expect(row?.volume1Day?.value).toBe(24_000)
    expect(row?.apr.equalTo(calculateApr(24_000, 1_200_000, 3000))).toBe(true)
    expect(row?.volOverTvl).toBe(calculate1DVolOverTvl(24_000, 1_200_000))
    expect(row?.feeTier).toBe(3000)
  })

  it('should use V2_BIPS when feeTier is missing on pool stats', () => {
    const pool = createSamplePoolStats({ feeTier: undefined })
    const { result } = renderTopPoolsHook({ poolStats: [pool] })
    expect(result.current.topPools?.[0]?.feeTier).toBe(V2_BIPS)
  })

  it('should read poolStatsV3 when protocol is V3', () => {
    const v3Pool = createSamplePoolStats({
      id: '0x1111111111111111111111111111111111111111',
      volume1Day: createExploreAmount(99_000),
    })
    const other = createSamplePoolStats({
      id: '0x2222222222222222222222222222222222222222',
      volume1Day: createExploreAmount(1_000),
    })
    const { result } = renderTopPoolsHook({
      poolStats: [other],
      poolStatsV3: [v3Pool],
      protocol: ProtocolVersion.V3,
    })
    expect(result.current.topPools).toHaveLength(1)
    expect(result.current.topPools?.[0]?.id).toBe(v3Pool.id)
    expect(result.current.topPools?.[0]?.volume1Day?.value).toBe(99_000)
  })

  it('should sort pools by 24h volume descending', () => {
    const low = createSamplePoolStats({
      id: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      volume1Day: createExploreAmount(100),
    })
    const high = createSamplePoolStats({
      id: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      volume1Day: createExploreAmount(500_000),
    })
    const { result } = renderTopPoolsHook({
      poolStats: [low, high],
      sortState: { sortBy: PoolSortFields.Volume24h, sortDirection: OrderDirection.Desc },
    })
    expect(result.current.topPools?.[0]?.id).toBe(high.id)
    expect(result.current.topPools?.[1]?.id).toBe(low.id)
  })

  it('should filter pools by token symbol search via exploreSearchStringAtom', () => {
    const usdcWeth = createSamplePoolStats()
    const other = createSamplePoolStats({
      id: '0xcccccccccccccccccccccccccccccccccccccccc',
      token0: createSampleTokenStats({
        symbol: 'DAI',
        address: '0x00000000000000000000000000000000000000d1',
      }),
      token1: createSampleTokenStats({
        symbol: 'LINK',
        address: '0x00000000000000000000000000000000000000d2',
      }),
    })
    const { result } = renderTopPoolsHook({
      poolStats: [usdcWeth, other],
      search: 'weth',
    })
    expect(result.current.topPools).toHaveLength(1)
    expect(result.current.topPools?.[0]?.token1?.symbol).toBe('WETH')
  })

  it('should surface boosted pools sorted by boostedApr', () => {
    const plain = createSamplePoolStats({ boostedApr: 0 })
    const boostedLow = createSamplePoolStats({
      id: '0xdddddddddddddddddddddddddddddddddddddddd',
      boostedApr: 2,
    })
    const boostedHigh = createSamplePoolStats({
      id: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      boostedApr: 10,
    })
    const { result } = renderTopPoolsHook({ poolStats: [plain, boostedLow, boostedHigh] })
    expect(result.current.topBoostedPools?.map((p) => p.id)).toEqual([
      boostedHigh.id,
      boostedLow.id,
    ])
  })
})
