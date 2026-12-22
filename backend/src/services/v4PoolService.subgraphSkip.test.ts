import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const mockIsPairCovered = jest.fn<(chainId: number, tokenIn: string, tokenOut: string) => Promise<boolean>>()
const mockApolloQuery = jest.fn<() => Promise<{ data?: { pools?: unknown[] } }>>()
const mockFetchV4FromStateView = jest.fn<() => Promise<null>>(async () => null)
const mockFetchV4PoolState = jest.fn<() => Promise<null>>(async () => null)
const mockGetLocalV4Pools = jest.fn<(...args: unknown[]) => unknown[]>(() => [])

jest.mock('./quoteService.multihop.js', () => ({
  isPairCoveredByWarmGraphPool: (chainId: number, tokenIn: string, tokenOut: string) =>
    mockIsPairCovered(chainId, tokenIn, tokenOut),
}))

jest.mock('../graphql/client.js', () => ({
  createChainApolloClient: () => ({
    query: mockApolloQuery,
  }),
}))

jest.mock('../graphql/services/localDataService.js', () => ({
  getLocalPoolsForTokenPairByVersion: (...args: unknown[]) => mockGetLocalV4Pools(...args),
}))

jest.mock('./quoteDataService.js', () => ({
  getTokensForQuoteByChain: async () => [],
}))

/** Isolate production StateView fee discovery — this suite asserts subgraph skip/query only. */
jest.mock('./listPoolsService.v4StateView.js', () => ({
  fetchV4PoolFromStateViewForListPools: () => mockFetchV4FromStateView(),
}))

jest.mock('./v4PoolStateViewService.js', () => {
  const actual = jest.requireActual('./v4PoolStateViewService.js') as typeof import('./v4PoolStateViewService.js')
  return {
    ...actual,
    fetchV4PoolStateFromStateView: () => mockFetchV4PoolState(),
    fetchV4PoolSlot0FromStateView: () => mockFetchV4PoolState(),
  }
})

describe('getV4PoolsForQuote subgraph skip', () => {
  const prevSubgraphFirst = process.env.QUOTE_USE_SUBGRAPH_FIRST
  const prevSkipWarm = process.env.QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM
  const prevSkipOnChain = process.env.QUOTE_SUBGRAPH_SKIP_ONCHAIN_POOL_REFRESH
  const prevV4PoolsJson = process.env.V4_POOLS_JSON
  const USDC_BASE = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'
  const WETH_BASE = '0x4200000000000000000000000000000000000006'

  beforeEach(() => {
    jest.resetModules()
    mockIsPairCovered.mockReset()
    mockApolloQuery.mockReset()
    mockFetchV4FromStateView.mockReset()
    mockFetchV4PoolState.mockReset()
    mockGetLocalV4Pools.mockReset()
    mockFetchV4FromStateView.mockResolvedValue(null)
    mockFetchV4PoolState.mockResolvedValue(null)
    mockGetLocalV4Pools.mockReturnValue([])
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    process.env.QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM = 'true'
    delete process.env.V4_POOLS_JSON
  })

  afterEach(() => {
    if (prevSubgraphFirst === undefined) {
      delete process.env.QUOTE_USE_SUBGRAPH_FIRST
    } else {
      process.env.QUOTE_USE_SUBGRAPH_FIRST = prevSubgraphFirst
    }
    if (prevSkipWarm === undefined) {
      delete process.env.QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM
    } else {
      process.env.QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM = prevSkipWarm
    }
    if (prevSkipOnChain === undefined) {
      delete process.env.QUOTE_SUBGRAPH_SKIP_ONCHAIN_POOL_REFRESH
    } else {
      process.env.QUOTE_SUBGRAPH_SKIP_ONCHAIN_POOL_REFRESH = prevSkipOnChain
    }
    if (prevV4PoolsJson === undefined) {
      delete process.env.V4_POOLS_JSON
    } else {
      process.env.V4_POOLS_JSON = prevV4PoolsJson
    }
  })

  it('should skip V4 subgraph when warm graphPool covers the pair', async () => {
    mockIsPairCovered.mockResolvedValue(true)

    const { getV4PoolsForQuote } = await import('./v4PoolService.js')
    const pools = await getV4PoolsForQuote(8453, USDC_BASE, WETH_BASE)

    expect(mockIsPairCovered).toHaveBeenCalledWith(
      8453,
      USDC_BASE,
      WETH_BASE,
    )
    expect(mockApolloQuery).not.toHaveBeenCalled()
    expect(mockFetchV4FromStateView).not.toHaveBeenCalled()
    expect(pools).toEqual([])
  })

  it('should not StateView-enrich local V4 pools when on-chain pool refresh is skipped', async () => {
    process.env.QUOTE_SUBGRAPH_SKIP_ONCHAIN_POOL_REFRESH = 'true'
    mockIsPairCovered.mockResolvedValue(true)
    mockGetLocalV4Pools.mockReturnValue([
      {
        id: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        chainId: 8453,
        protocolVersion: 'V4',
        token0: { id: USDC_BASE, address: USDC_BASE, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
        token1: { id: WETH_BASE, address: WETH_BASE, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
        feeTier: '3000',
        // Missing sqrtPrice / liquidity — previously triggered StateView enrich + multi-URL RPC hang.
        hooks: '0x0000000000000000000000000000000000000000',
      },
    ])

    const { getV4PoolsForQuote } = await import('./v4PoolService.js')
    const pools = await getV4PoolsForQuote(8453, USDC_BASE, WETH_BASE)

    expect(pools.length).toBeGreaterThan(0)
    expect(mockFetchV4PoolState).not.toHaveBeenCalled()
    expect(mockFetchV4FromStateView).not.toHaveBeenCalled()
  })

  it('should query V4 subgraph when warm graphPool does not cover the pair', async () => {
    mockIsPairCovered.mockResolvedValue(false)
    mockApolloQuery.mockResolvedValue({ data: { pools: [] } })

    const { getV4PoolsForQuote } = await import('./v4PoolService.js')
    await getV4PoolsForQuote(8453, USDC_BASE, WETH_BASE)

    expect(mockIsPairCovered).toHaveBeenCalled()
    expect(mockApolloQuery).toHaveBeenCalled()
    // Production still runs StateView fee discovery after empty subgraph; stub keeps the unit test offline.
    expect(mockFetchV4FromStateView).toHaveBeenCalled()
  })
})
