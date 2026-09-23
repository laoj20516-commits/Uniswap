import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Token } from '@laotl5342/sdk-core'
import { FeeAmount, Pool, TickMath, nearestUsableTick, TICK_SPACINGS } from '@laotl5342/v3-sdk'

jest.mock('../graphql/services/localDataServicePools.js', () => ({
  getLocalPoolsByChainId: jest.fn(() => []),
  getLocalPoolsForTokenPair: jest.fn(() => []),
}))

jest.mock('../graphql/services/poolService.subgraph.js', () => ({
  fetchPoolsFromSubgraphForQuote: jest.fn(),
}))

import { getLocalPoolsByChainId, getLocalPoolsForTokenPair } from '../graphql/services/localDataServicePools.js'
import { fetchPoolsFromSubgraphForQuote } from '../graphql/services/poolService.subgraph.js'
import {
  clearLocalGraphPoolCache,
  loadGraphPoolsForChain,
  mergePoolsIntoLocalGraphCache,
  graphIncludesToken,
} from './quoteService.multihop.js'
import {
  ensureTokensCoveredInLocalGraph,
  poolInfoToLocalGraphPool,
} from './quoteService.multihop.graphEnrichment.js'

const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const RLUSD = '0x8292Bb45bf1Ee4d140127049757C2E0fF06317eD'

function syntheticTicks(fee: FeeAmount, liquidity: string) {
  const tickSpacing = TICK_SPACINGS[fee]
  return [
    { index: nearestUsableTick(TickMath.MIN_TICK, tickSpacing), liquidityGross: liquidity, liquidityNet: liquidity },
    { index: nearestUsableTick(TickMath.MAX_TICK, tickSpacing), liquidityGross: liquidity, liquidityNet: `-${liquidity}` },
  ]
}

describe('quoteService.multihop.graphEnrichment', () => {
  beforeEach(() => {
    clearLocalGraphPoolCache()
    jest.mocked(getLocalPoolsByChainId).mockReturnValue([])
    jest.mocked(getLocalPoolsForTokenPair).mockReturnValue([])
    jest.mocked(fetchPoolsFromSubgraphForQuote).mockReset()
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete process.env.USE_LOCAL_ONLY
  })

  it('should merge SDK pools into warm graph and cover RLUSD after hub-edge enrich', async () => {
    const weth = new Token(1, WETH, 18, 'WETH')
    const usdc = new Token(1, USDC, 6, 'USDC')
    const rlusd = new Token(1, RLUSD, 18, 'RLUSD')
    const liq = '1000000000000000000'
    const sqrt = TickMath.getSqrtRatioAtTick(0).toString()
    const wethUsdc = new Pool(weth, usdc, FeeAmount.LOW, sqrt, liq, 0, syntheticTicks(FeeAmount.LOW, liq))
    mergePoolsIntoLocalGraphCache(1, [wethUsdc])

    jest.mocked(fetchPoolsFromSubgraphForQuote).mockImplementation(async (_chainId, tokenIn, tokenOut) => {
      const a = tokenIn.toLowerCase()
      const b = tokenOut.toLowerCase()
      const isRlusdUsdc =
        (a === RLUSD.toLowerCase() && b === USDC.toLowerCase()) ||
        (b === RLUSD.toLowerCase() && a === USDC.toLowerCase())
      if (!isRlusdUsdc) {
        return { v3Pools: [], v2Pools: [] }
      }
      return {
        v3Pools: [
          {
            id: '0xrulusd',
            token0: { id: USDC.toLowerCase(), symbol: 'USDC', name: 'USDC', decimals: 6 },
            token1: { id: RLUSD.toLowerCase(), symbol: 'RLUSD', name: 'RLUSD', decimals: 18 },
            feeTier: '500',
            liquidity: liq,
            sqrtPrice: sqrt,
            tick: '0',
            token0Price: '1',
            token1Price: '1',
            totalValueLockedUSD: '1000',
          },
        ],
        v2Pools: [],
      }
    })

    const before = await loadGraphPoolsForChain(1)
    expect(graphIncludesToken(1, before, RLUSD)).toBe(false)

    const result = await ensureTokensCoveredInLocalGraph(1, [WETH, RLUSD])
    expect(result.mergedCount).toBeGreaterThan(0)
    expect(result.allCovered).toBe(true)

    const after = await loadGraphPoolsForChain(1)
    expect(graphIncludesToken(1, after, RLUSD)).toBe(true)
    expect(graphIncludesToken(1, after, WETH)).toBe(true)
    // unused but proves converter works
    expect(poolInfoToLocalGraphPool(1, {
      id: 'x',
      token0: { id: USDC.toLowerCase(), symbol: 'USDC', name: 'USDC', decimals: 6 },
      token1: { id: RLUSD.toLowerCase(), symbol: 'RLUSD', name: 'RLUSD', decimals: 18 },
      feeTier: '500',
      liquidity: liq,
      sqrtPrice: sqrt,
      tick: '0',
      token0Price: '1',
      token1Price: '1',
      totalValueLockedUSD: '1',
    })).toBeInstanceOf(Pool)
    expect(rlusd.symbol).toBe('RLUSD')
  })
})
