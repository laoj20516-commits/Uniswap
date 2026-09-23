/**
 * Local graph closed loop: V4 pools participate in LocalGraphRouteProvider so
 * ETH → USDC (V3) → apxUSD (V4) can quote without SOR escalation.
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('../graphql/services/localDataServicePools.js', () => ({
  getLocalPoolsForTokenPair: jest.fn(),
  getLocalPoolsByChainId: jest.fn(),
}))

import { clearCache } from '../graphql/utils/graphQLcache.js'
import {
  clearLocalGraphPoolCache,
  findMultiHopRoute,
  isV4DynamicFeeMissingHook,
} from './quoteService.multihop.js'
import { DYNAMIC_FEE_FLAG } from '@uniswap/v4-sdk'
import { clearQuoteServiceConfigCache } from './config/quoteServiceConfig.js'
import * as pools from '../graphql/services/localDataServicePools.js'
import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'

const mockGetLocalPoolsByChainId = pools.getLocalPoolsByChainId as jest.MockedFunction<
  typeof pools.getLocalPoolsByChainId
>
const mockGetLocalPoolsForTokenPair = pools.getLocalPoolsForTokenPair as jest.MockedFunction<
  typeof pools.getLocalPoolsForTokenPair
>

const WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const APXUSD = '0x98a878b1cd98131b271883b390f68d2c90674665'
const APX_USDC_POOL_ID = '0x2480aea56b9b5d691713fc84efe6443eadd888773490ef12aed44655d96a63b1'

describe('quoteService.multihop local V4 graph closed loop', () => {
  beforeEach(() => {
    clearCache()
    clearQuoteServiceConfigCache()
    clearLocalGraphPoolCache()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsForTokenPair.mockReset()
    mockGetLocalPoolsForTokenPair.mockReturnValue([])
    delete process.env.QUOTE_USE_SUBGRAPH_FIRST
  })

  it('should treat DYNAMIC_FEE_FLAG fee without hooks as missing hook (v4-sdk invariant)', () => {
    expect(isV4DynamicFeeMissingHook(DYNAMIC_FEE_FLAG, '0x0000000000000000000000000000000000000000')).toBe(true)
    expect(isV4DynamicFeeMissingHook(DYNAMIC_FEE_FLAG, '0x1111111111111111111111111111111111111111')).toBe(false)
    expect(isV4DynamicFeeMissingHook(100, '0x0000000000000000000000000000000000000000')).toBe(false)
  })

  it('should find ETH→apxUSD mixed route when local graph includes V3 WETH-USDC and V4 USDC-apxUSD', async () => {
    const wethUsdcV3 = {
      id: 'weth-usdc-v3',
      protocolVersion: 'V3',
      chainId: 1,
      feeTier: 500,
      token0: { address: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
      token1: { address: WETH, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
      liquidity: '5544621101386489381',
      sqrtPrice: '1899732259980297845970472167681165',
      tick: 201280,
      token0Supply: '10000000',
      token1Supply: '3000',
      totalValueLockedUSD: '10000000',
    }
    const apxUsdcV4 = {
      id: APX_USDC_POOL_ID,
      poolId: APX_USDC_POOL_ID,
      protocolVersion: 'V4',
      chainId: 1,
      feeTier: 100,
      hook: null,
      token0: { address: APXUSD, symbol: 'apxUSD', name: 'apxUSD', decimals: 18 },
      token1: { address: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
      token0Supply: '8641871.126497126518655653',
      token1Supply: '2124620.689316',
      liquidity: '4284938528118969687',
      sqrtPrice: '79228162514264337593543950336',
      tick: 0,
      totalValueLockedUSD: '10000000',
    }

    mockGetLocalPoolsByChainId.mockReturnValue([wethUsdcV3, apxUsdcV4] as never)

    const result = await findMultiHopRoute(
      1,
      DEFAULT_NATIVE_ADDRESS,
      18,
      'ETH',
      APXUSD,
      18,
      'apxUSD',
      '1000000000000000000',
      true,
      3,
      { v3Pools: [], v2Pools: [] }
    )

    expect(result.quote === '0').toBe(false)
    expect(result.route.length).toBeGreaterThan(0)
    const hopTypes = result.route[0].map((h) => h.type)
    expect(hopTypes).toContain('v4-pool')
    expect(hopTypes.some((t) => t === 'v3-pool' || t === 'v2-pool')).toBe(true)
  })
})
