/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * ESM + --experimental-vm-modules：mock `localDataServicePools`（薄 re-export），避免 mock 整个 localDataService。
 */
import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'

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

const WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const DAI = '0x6b175474e89094c44da98b954eedeac495271d0f'
const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'

const TOKEN_A = '0x1000000000000000000000000000000000000001'
const TOKEN_B = '0x1000000000000000000000000000000000000002'
const TOKEN_C = '0x1000000000000000000000000000000000000003'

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

function makeV3Pool(
  token0: { address: string; symbol: string; name: string; decimals: number | string },
  token1: { address: string; symbol: string; name: string; decimals: number | string }
): any {
  return {
    id: `${token0.address}-${token1.address}-3000`,
    protocolVersion: 'V3',
    token0,
    token1,
    feeTier: 3000,
    liquidity: '1000000000000000000000000',
    sqrtPrice: '79228162514264337593543950336',
    tick: '0',
    token0Price: '1',
    token1Price: '1',
    totalValueLockedUSD: '1000000',
  }
}

describe('buildRouteAndQuote provider-backed multihop', () => {
  beforeEach(() => {
    clearCache()
    clearQuoteServiceConfigCache()
    clearLocalGraphPoolCache()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsForTokenPair.mockReset()
    delete process.env.QUOTE_SERVICE_ENABLE_ROUTE_CACHE
  })

  it('uses LocalGraphRouteProvider for exact-input native to USDC multihop', async () => {
    mockGetLocalPoolsByChainId.mockReturnValue([
      makeV2Pool(
        { address: WETH, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
        { address: DAI, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
        '100.0',
        '200000.0'
      ),
      makeV2Pool(
        { address: DAI, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
        { address: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
        '200000.0',
        '200000.0'
      ),
    ])

    const result = await buildRouteAndQuote(
      { v3Pools: [], v2Pools: [] },
      DEFAULT_NATIVE_ADDRESS,
      1,
      18,
      'ETH',
      USDC,
      1,
      6,
      'USDC',
      '1000000000000000000',
      true,
      true
    )

    expect(result.route).toHaveLength(1)
    expect(result.route[0]).toHaveLength(2)
    expect(result.route[0].map((hop: { type: string }) => hop.type)).toEqual(['v2-pool', 'v2-pool'])
    expect(result.route[0][0].tokenIn.address).toBe(DEFAULT_NATIVE_ADDRESS)
    expect(result.route[0][1].tokenOut.address).toBe(USDC)
    expect(result.quoteDecimals).toBe('6')
    expect(result.quote === '0').toBe(false)
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalledTimes(1)
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalledTimes(0)
  })

  it('uses LocalGraphRouteProvider for exact-output native to USDC multihop', async () => {
    mockGetLocalPoolsByChainId.mockReturnValue([
      makeV2Pool(
        { address: WETH, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
        { address: DAI, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
        '100.0',
        '200000.0'
      ),
      makeV2Pool(
        { address: DAI, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
        { address: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
        '200000.0',
        '200000.0'
      ),
    ])

    const desiredOutput = '100000000'
    const result = await buildRouteAndQuote(
      { v3Pools: [], v2Pools: [] },
      DEFAULT_NATIVE_ADDRESS,
      1,
      18,
      'ETH',
      USDC,
      1,
      6,
      'USDC',
      desiredOutput,
      false,
      true
    )

    expect(result.route).toHaveLength(1)
    expect(result.route[0]).toHaveLength(2)
    expect(result.route[0][0].tokenIn.address).toBe(DEFAULT_NATIVE_ADDRESS)
    expect(result.route[0][1].tokenOut.address).toBe(USDC)
    expect(result.route[0][1].amountOut).toBe(desiredOutput)
    expect(result.quoteDecimals).toBe('18')
    expect(result.quote === '0').toBe(false)
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalledTimes(1)
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalledTimes(0)
  })

  it('builds a mixed V2 and V3 provider route when local graph contains both protocols', async () => {
    mockGetLocalPoolsByChainId.mockReturnValue([
      makeV2Pool(
        { address: TOKEN_A, symbol: 'TKA', name: 'Token A', decimals: 18 },
        { address: TOKEN_B, symbol: 'TKB', name: 'Token B', decimals: 18 },
        '100000.0',
        '100000.0'
      ),
      makeV3Pool(
        { address: TOKEN_B, symbol: 'TKB', name: 'Token B', decimals: 18 },
        { address: TOKEN_C, symbol: 'TKC', name: 'Token C', decimals: 18 }
      ),
    ])

    const result = await buildRouteAndQuote(
      { v3Pools: [], v2Pools: [] },
      TOKEN_A,
      1,
      18,
      'TKA',
      TOKEN_C,
      1,
      18,
      'TKC',
      '1000000000000000000',
      true,
      true
    )

    expect(result.route).toHaveLength(1)
    expect(result.route[0]).toHaveLength(2)
    expect(result.route[0].map((hop: { type: string }) => hop.type)).toEqual(['v2-pool', 'v3-pool'])
    expect(result.route[0][0].tokenIn.address).toBe(TOKEN_A)
    expect(result.route[0][1].tokenOut.address).toBe(TOKEN_C)
    expect(result.quoteDecimals).toBe('18')
    expect(result.quote === '0').toBe(false)
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalledTimes(0)
  })
})
