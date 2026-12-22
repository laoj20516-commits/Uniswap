/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Mock `localDataServicePools`（薄 re-export）；CommonJS Jest 顶层 `jest.mock` + 静态 import。
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import { LocalGraphRouteProvider } from '@laotl5342/router-sdk'

import { DEFAULT_NATIVE_ADDRESS } from '../constants/chainAddresses.js'

jest.mock('../graphql/services/localDataServicePools.js', () => ({
  getLocalPoolsForTokenPair: jest.fn(),
  getLocalPoolsByChainId: jest.fn(),
}))

import { clearCache } from '../graphql/utils/graphQLcache.js'
import { clearLocalGraphPoolCache } from './quoteService.multihop.js'
import { clearQuoteServiceConfigCache } from './config/quoteServiceConfig.js'
import * as pools from '../graphql/services/localDataServicePools.js'
import { loadLocalPoolsFixture } from '../graphql/services/localPoolsFixture.js'
import { mapPoolIdsToRequestCurrencies } from './currencyForPools.js'
import { buildRouteAndQuote } from './quoteService.routeUtils.js'

const mockGetLocalPoolsByChainId = pools.getLocalPoolsByChainId as jest.MockedFunction<
  typeof pools.getLocalPoolsByChainId
>
const mockGetLocalPoolsForTokenPair = pools.getLocalPoolsForTokenPair as jest.MockedFunction<
  typeof pools.getLocalPoolsForTokenPair
>

const WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const DAI = '0x6b175474e89094c44da98b954eedeac495271d0f'
const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const APXUSD = '0x98a878b1cd98131b271883b390f68d2c90674665'
const APX_USDC_POOL_ID = '0x2480aea56b9b5d691713fc84efe6443eadd888773490ef12aed44655d96a63b1'
const USDC_BASE = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'
const CBTC_BASE = '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf'

const TOKEN_A = '0x1000000000000000000000000000000000000001'
const TOKEN_B = '0x1000000000000000000000000000000000000002'
const TOKEN_C = '0x1000000000000000000000000000000000000003'
const TOKEN_D = '0x1000000000000000000000000000000000000004'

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
    token0: { ...token0, id: token0.address },
    token1: { ...token1, id: token1.address },
    feeTier: 3000,
    liquidity: '1000000000000000000000000',
    sqrtPrice: '79228162514264337593543950336',
    tick: '0',
    token0Price: '1',
    token1Price: '1',
    totalValueLockedUSD: '1000000',
  }
}

function makeV3PoolWithSqrt(
  token0: { address: string; symbol: string; name: string; decimals: number | string },
  token1: { address: string; symbol: string; name: string; decimals: number | string },
  sqrtPrice: string
): any {
  return {
    id: `${token0.address}-${token1.address}-3000`,
    protocolVersion: 'V3',
    token0: { ...token0, id: token0.address },
    token1: { ...token1, id: token1.address },
    feeTier: '3000',
    liquidity: '1000000000000000000000000',
    sqrtPrice,
    tick: '0',
    token0Price: '1',
    token1Price: '1',
    totalValueLockedUSD: '1000000',
  }
}

function makeV4Pool(params: {
  poolId: string
  feeTier: number
  token0: { address: string; symbol: string; name: string; decimals: number }
  token1: { address: string; symbol: string; name: string; decimals: number }
  liquidity: string
  sqrtPrice: string
  tick?: number
  token0Supply?: string
  token1Supply?: string
}): any {
  return {
    id: params.poolId,
    poolId: params.poolId,
    protocolVersion: 'V4',
    chainId: 1,
    feeTier: params.feeTier,
    hook: null,
    token0: params.token0,
    token1: params.token1,
    liquidity: params.liquidity,
    sqrtPrice: params.sqrtPrice,
    tick: params.tick ?? 0,
    token0Supply: params.token0Supply ?? '1000000',
    token1Supply: params.token1Supply ?? '1000000',
    totalValueLockedUSD: '10000000',
  }
}

describe('buildRouteAndQuote provider-backed multihop', () => {
  beforeEach(() => {
    clearCache()
    clearQuoteServiceConfigCache()
    clearLocalGraphPoolCache()
    jest.restoreAllMocks()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsByChainId.mockImplementation((id: string | number) => loadLocalPoolsFixture(id))
    mockGetLocalPoolsForTokenPair.mockReset()
    mockGetLocalPoolsForTokenPair.mockReturnValue([])
    delete process.env.QUOTE_SERVICE_ENABLE_ROUTE_CACHE
    delete process.env.QUOTE_USE_SUBGRAPH_FIRST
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

  it('matches direct V3 pool when mapPoolIds rewrote WETH id to native symbol ETH (routing-api E2E native -> erc20)', async () => {
    const rawPools = {
      v2Pools: [] as any[],
      v3Pools: [
        makeV3Pool(
          { address: WETH, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
          { address: DAI, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 }
        ),
      ],
    }
    const pools = mapPoolIdsToRequestCurrencies(rawPools, 'ETH', DAI, WETH, DAI)

    const result = await buildRouteAndQuote(
      pools,
      'ETH',
      1,
      18,
      'ETH',
      DAI,
      1,
      18,
      'DAI',
      '100000000000000000',
      true,
      true,
      WETH,
      DAI
    )

    expect(result.route.length).toBeGreaterThan(0)
    expect(result.route[0][0].type).toBe('v3-pool')
    expect((result.route[0][0] as { tokenIn: { address: string } }).tokenIn.address.toLowerCase()).toBe(WETH)
    expect(result.quote === '0').toBe(false)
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

  it('should return multi-hop route containing v4-pool when direct pools are empty (ETH→apxUSD via USDC)', async () => {
    // No direct ETH/apxUSD pools: buildRouteAndQuote must use local graph multihop (V3 + V4).
    mockGetLocalPoolsByChainId.mockReturnValue([
      {
        id: 'weth-usdc-v3',
        protocolVersion: 'V3',
        chainId: 1,
        feeTier: 500,
        token0: { address: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6, id: USDC },
        token1: { address: WETH, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, id: WETH },
        liquidity: '5544621101386489381',
        sqrtPrice: '1899732259980297845970472167681165',
        tick: 201280,
        token0Supply: '10000000',
        token1Supply: '3000',
        totalValueLockedUSD: '10000000',
      },
      makeV4Pool({
        poolId: APX_USDC_POOL_ID,
        feeTier: 100,
        token0: { address: APXUSD, symbol: 'apxUSD', name: 'apxUSD', decimals: 18 },
        token1: { address: USDC, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
        liquidity: '4284938528118969687',
        sqrtPrice: '79228162514264337593543950336',
        tick: 0,
        token0Supply: '8641871.126497126518655653',
        token1Supply: '2124620.689316',
      }),
    ])

    const result = await buildRouteAndQuote(
      { v3Pools: [], v2Pools: [] },
      DEFAULT_NATIVE_ADDRESS,
      1,
      18,
      'ETH',
      APXUSD,
      1,
      18,
      'apxUSD',
      '1000000000000000000',
      true,
      true
    )

    expect(result.route).toHaveLength(1)
    expect(result.route[0].length).toBeGreaterThanOrEqual(2)
    const hopTypes = result.route[0].map((hop: { type: string }) => hop.type)
    expect(hopTypes).toContain('v4-pool')
    expect(hopTypes.some((t) => t === 'v3-pool' || t === 'v2-pool')).toBe(true)
    expect(result.route[0][0].tokenIn.address).toBe(DEFAULT_NATIVE_ADDRESS)
    expect(result.route[0][result.route[0].length - 1].tokenOut.address.toLowerCase()).toBe(APXUSD)
    expect(result.quoteDecimals).toBe('18')
    expect(result.quote === '0').toBe(false)
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalled()
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalledTimes(0)
  })

  it('falls back to legacy BFS when provider finds no route and both tokens are in the local graph', async () => {
    mockGetLocalPoolsByChainId.mockReturnValue([
      makeV2Pool(
        { address: TOKEN_A, symbol: 'TKA', name: 'Token A', decimals: 18 },
        { address: TOKEN_B, symbol: 'TKB', name: 'Token B', decimals: 18 },
        '100000.0',
        '100000.0'
      ),
      makeV2Pool(
        { address: TOKEN_C, symbol: 'TKC', name: 'Token C', decimals: 18 },
        { address: TOKEN_D, symbol: 'TKD', name: 'Token D', decimals: 18 },
        '100000.0',
        '100000.0'
      ),
    ])
    jest.spyOn(LocalGraphRouteProvider.prototype as any, 'getRoute').mockResolvedValue(null)

    const result = await buildRouteAndQuote(
      { v3Pools: [], v2Pools: [] },
      TOKEN_B,
      1,
      18,
      'TKB',
      TOKEN_C,
      1,
      18,
      'TKC',
      '1000000000000000000',
      true,
      true
    )

    expect(result.route).toHaveLength(0)
    expect(result.quote).toBe('0')
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalled()
  })

  it('returns input-side quote raw for EXACT_OUTPUT direct V3 (Trading API quote field contract)', async () => {
    const poolsForRoute = {
      v2Pools: [] as any[],
      v3Pools: [
        makeV3PoolWithSqrt(
          { address: USDC_BASE, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
          { address: CBTC_BASE, symbol: 'cbBTC', name: 'Coinbase Wrapped BTC', decimals: 8 },
          '4370000000000000000000000'
        ),
      ],
    }

    const result = await buildRouteAndQuote(
      poolsForRoute,
      USDC_BASE,
      8453,
      6,
      'USDC',
      CBTC_BASE,
      8453,
      8,
      'cbBTC',
      '800000000',
      false,
      true
    )

    expect(result.route).toHaveLength(1)
    expect(result.quoteDecimals).toBe('6')
    expect(result.quote).not.toBe('800000000')
    expect(BigInt(result.quote)).toBeGreaterThan(0n)
    expect((result.route[0][0] as { amountIn?: string }).amountIn).toBe(result.quote)
    expect((result.route[0][0] as { amountOut?: string }).amountOut).toBe('800000000')
  })
})
