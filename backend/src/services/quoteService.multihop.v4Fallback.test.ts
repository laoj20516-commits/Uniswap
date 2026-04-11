/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * ESM：与 quoteService.routeUtils.test 一致，mock `localDataServicePools` + 动态 import multihop/routeUtils。
 */
import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

import JSBI from 'jsbi'
import { Token as UniToken } from '@uniswap/sdk-core'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { TradeType } from '@laotl5342/sdk-core'
import { LocalGraphRouteProvider } from '@laotl5342/router-sdk'

import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'

const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const DAI_MAINNET = '0x6b175474e89094c44da98b954eedeac495271d0f'

const uniToken0 = new UniToken(1, '0x0000000000000000000000000000000000000001', 18, 'T0', 'Token0')
const uniToken1 = new UniToken(1, '0x0000000000000000000000000000000000000002', 18, 'T1', 'Token1')
const v4Pool = new V4Pool(
  uniToken0,
  uniToken1,
  3000,
  60,
  '0x0000000000000000000000000000000000000000',
  JSBI.BigInt('79228162514264337593543950336'),
  JSBI.BigInt('1000000000000000000'),
  0
)

const mockGetRoute = jest.fn()

let clearCache: () => void
let clearLocalGraphPoolCache: () => void
let clearQuoteServiceConfigCache: () => void
let buildRouteAndQuote: typeof import('./quoteService.routeUtils.js').buildRouteAndQuote
let mockGetLocalPoolsByChainId: jest.Mock
let mockGetLocalPoolsForTokenPair: jest.Mock

beforeAll(async () => {
  await jest.unstable_mockModule('../graphql/services/localDataServicePools.js', () => ({
    getLocalPoolsForTokenPair: jest.fn(),
    getLocalPoolsByChainId: jest.fn(),
  }))
  const pools = await import('../graphql/services/localDataServicePools.js')
  mockGetLocalPoolsByChainId = pools.getLocalPoolsByChainId as jest.Mock
  mockGetLocalPoolsForTokenPair = pools.getLocalPoolsForTokenPair as jest.Mock

  const cache = await import('../graphql/utils/graphQLcache.js')
  clearCache = cache.clearCache
  const multihop = await import('./quoteService.multihop.js')
  clearLocalGraphPoolCache = multihop.clearLocalGraphPoolCache
  const cfg = await import('./config/quoteServiceConfig.js')
  clearQuoteServiceConfigCache = cfg.clearQuoteServiceConfigCache
  const routeUtils = await import('./quoteService.routeUtils.js')
  buildRouteAndQuote = routeUtils.buildRouteAndQuote
})

function makeV2Pool(
  token0: { address: string; symbol: string; name: string; decimals: number | string },
  token1: { address: string; symbol: string; name: string; decimals: number | string },
  reserve0: string,
  reserve1: string
): any {
  return {
    id: `${token0.address}-${token1.address}-v2`,
    protocolVersion: 'V2',
    token0,
    token1,
    reserve0,
    reserve1,
    reserveUSD: '1000000',
    totalValueLockedUSD: '1000000',
  }
}

describe('quoteService.multihop - v4 trade fallback', () => {
  let getRouteSpy: any

  beforeEach(() => {
    clearCache()
    clearQuoteServiceConfigCache()
    clearLocalGraphPoolCache()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsForTokenPair.mockReset()
    mockGetRoute.mockReset()
    delete process.env.QUOTE_SERVICE_ENABLE_ROUTE_CACHE

    getRouteSpy = jest.spyOn(LocalGraphRouteProvider.prototype as any, 'getRoute')
  })

  it('returns empty legacy route when provider trade contains V4Pool, then falls back to legacy BFS', async () => {
    const wethDai = makeV2Pool(
      { address: WETH_MAINNET, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      '100.0',
      '200000.0'
    )
    const daiUsdc = makeV2Pool(
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      { address: USDC_MAINNET, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
      '200000.0',
      '200000.0'
    )
    mockGetLocalPoolsByChainId.mockReturnValue([wethDai, daiUsdc])

    getRouteSpy.mockResolvedValue({
      tradeType: TradeType.EXACT_INPUT,
      swaps: [{ route: { pools: [v4Pool] } }],
    })

    mockGetLocalPoolsForTokenPair.mockImplementation((chainId: unknown, tokenA: unknown, tokenB: unknown) => {
      const a = String(tokenA).toLowerCase()
      const b = String(tokenB).toLowerCase()
      const native = DEFAULT_NATIVE_ADDRESS.toLowerCase()
      const weth = WETH_MAINNET.toLowerCase()
      const usdc = USDC_MAINNET.toLowerCase()
      const dai = DAI_MAINNET.toLowerCase()
      const pair = [a, b].sort().join(',')
      if (Number(chainId) !== 1) return []
      if (pair === [native, usdc].sort().join(',') || pair === [weth, usdc].sort().join(',')) return []
      if (pair === [native, dai].sort().join(',') || pair === [weth, dai].sort().join(',')) return [wethDai]
      if (pair === [dai, usdc].sort().join(',')) return [daiUsdc]
      return []
    })

    const result = await buildRouteAndQuote(
      { v3Pools: [], v2Pools: [] },
      DEFAULT_NATIVE_ADDRESS,
      1,
      18,
      'ETH',
      USDC_MAINNET,
      1,
      6,
      'USDC',
      '1000000000000000000',
      true,
      false
    )

    expect(result.route).toHaveLength(1)
    expect(result.route[0]).toHaveLength(2)
    expect(result.route[0].map((hop: { type: string }) => hop.type)).toEqual(['v2-pool', 'v2-pool'])
    expect(result.quote === '0').toBe(false)

    expect(getRouteSpy).toHaveBeenCalled()
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalled()
  })
})
