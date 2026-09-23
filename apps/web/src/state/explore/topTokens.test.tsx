import {
  TokenSortMethod,
  exploreSearchStringAtom,
  filterTimeAtom,
  sortAscendingAtom,
  sortMethodAtom,
} from 'components/Tokens/state'
import { TimePeriod } from 'graphql/data/util'
import { Provider as JotaiProvider, createStore } from 'jotai'
import type { ReactNode } from 'react'
import { ExploreContext } from 'state/explore'
import {
  createExploreAmount,
  createExploreContextValue,
  createExplorePriceHistory,
  createSampleTokenStats,
} from 'state/explore/exploreStatsTestFixtures'
import { useTopTokens } from 'state/explore/topTokens'
import { renderHook } from 'test-utils/renderHookUnit'

function renderTopTokensHook(
  opts: {
    tokens?: ReturnType<typeof createSampleTokenStats>[]
    timePeriod?: TimePeriod
    search?: string
    sortMethod?: TokenSortMethod
    sortAscending?: boolean
  } = {},
) {
  const store = createStore()
  store.set(filterTimeAtom, opts.timePeriod ?? TimePeriod.DAY)
  store.set(sortMethodAtom, opts.sortMethod ?? TokenSortMethod.VOLUME)
  store.set(sortAscendingAtom, opts.sortAscending ?? false)
  if (opts.search) {
    store.set(exploreSearchStringAtom, opts.search)
  }

  const wrapper = ({ children }: { children: ReactNode }) => (
    <JotaiProvider store={store}>
      <ExploreContext.Provider value={createExploreContextValue({ tokenStats: opts.tokens })}>
        {children}
      </ExploreContext.Provider>
    </JotaiProvider>
  )

  return { store, ...renderHook(() => useTopTokens(), { wrapper }) }
}

describe('useTopTokens', () => {
  it('should map token volume and priceHistory from filterTimeAtom via tokenTimePeriodPipeline', () => {
    const token = createSampleTokenStats({
      volume1Day: createExploreAmount(10),
      volume1Week: createExploreAmount(70),
      priceHistoryDay: createExplorePriceHistory([1, 2]),
      priceHistoryWeek: createExplorePriceHistory([3, 4, 5]),
    })
    const { result } = renderTopTokensHook({ tokens: [token], timePeriod: TimePeriod.WEEK })

    expect(result.current.topTokens?.[0]?.volume?.value).toBe(70)
    expect(result.current.topTokens?.[0]?.priceHistory).toHaveLength(3)
    expect(result.current.topTokens?.[0]?.priceHistory?.[0]?.value).toBe(3)
  })

  it('should sort tokens by volume descending when sortMethod is VOLUME', () => {
    const low = createSampleTokenStats({
      address: '0x0000000000000000000000000000000000000001',
      symbol: 'LOW',
      volume1Day: createExploreAmount(100),
    })
    const high = createSampleTokenStats({
      address: '0x0000000000000000000000000000000000000002',
      symbol: 'HIGH',
      volume1Day: createExploreAmount(900_000),
    })
    const { result } = renderTopTokensHook({
      tokens: [low, high],
      timePeriod: TimePeriod.DAY,
      sortMethod: TokenSortMethod.VOLUME,
    })
    expect(result.current.topTokens?.[0]?.symbol).toBe('HIGH')
    expect(result.current.topTokens?.[1]?.symbol).toBe('LOW')
  })

  it('should filter tokens by symbol via exploreSearchStringAtom', () => {
    const usdc = createSampleTokenStats({ symbol: 'USDC', name: 'USD Coin' })
    const dai = createSampleTokenStats({
      address: '0x0000000000000000000000000000000000000006',
      symbol: 'DAI',
      name: 'Dai',
    })
    const { result } = renderTopTokensHook({ tokens: [usdc, dai], search: 'usdc' })
    expect(result.current.topTokens).toHaveLength(1)
    expect(result.current.topTokens?.[0]?.symbol).toBe('USDC')
  })

  it('should build sparklines map keyed by token address with selected period priceHistory', () => {
    const token = createSampleTokenStats({
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      priceHistoryDay: createExplorePriceHistory([10, 20, 30]),
    })
    const { result } = renderTopTokensHook({ tokens: [token], timePeriod: TimePeriod.DAY })
    const key = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
    expect(result.current.sparklines[key]).toHaveLength(3)
  })

  it('should assign tokenSortRank by sorted order', () => {
    const first = createSampleTokenStats({
      address: '0x00000000000000000000000000000000000000a1',
      symbol: 'AAA',
      volume1Day: createExploreAmount(500),
    })
    const second = createSampleTokenStats({
      address: '0x00000000000000000000000000000000000000b2',
      symbol: 'BBB',
      volume1Day: createExploreAmount(100),
    })
    const { result } = renderTopTokensHook({ tokens: [second, first] })
    const ranks = Object.values(result.current.tokenSortRank)
    expect(ranks).toContain(1)
    expect(ranks).toContain(2)
    expect(result.current.topTokens?.[0]?.symbol).toBe('AAA')
  })

  it('should cap results at 100 tokens', () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      createSampleTokenStats({
        address: `0x${String(i).padStart(40, '0')}`,
        symbol: `T${i}`,
        volume1Day: createExploreAmount(i),
      }),
    )
    const { result } = renderTopTokensHook({ tokens: many })
    expect(result.current.topTokens).toHaveLength(100)
  })
})
