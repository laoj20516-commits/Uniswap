/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it, jest } from '@jest/globals'

class MockV3Pool {
  public token0: { equals: (other: any) => boolean }
  public fee = 3000
  public liquidity = { toString: () => '1000' }
  public sqrtRatioX96 = { toString: () => '1' }
  public tickCurrent = 1
  constructor(token0: any) {
    this.token0 = token0
  }
}

let Protocol: typeof import('@laotl5342/router-sdk').Protocol
let sorSwapRouteToUraRoute: typeof import('./sorSwapRouteToUraRoute.js').sorSwapRouteToUraRoute

beforeAll(async () => {
  await jest.unstable_mockModule('@laotl5342/router-sdk', () => ({
    Protocol: { V2: 'V2', V3: 'V3', MIXED: 'MIXED' },
  }))

  await jest.unstable_mockModule('@uniswap/smart-order-router', () => ({
    getAddress: (token: { address: string }) => token.address,
    routeAmountsToString: () => 'route-string',
    V4_ETH_WETH_FAKE_POOL: {},
    MixedRoute: class MixedRoute {},
    V2Route: class V2Route {},
    V3Route: class V3Route {},
    V4Route: class V4Route {},
  }))

  await jest.unstable_mockModule('@laotl5342/v2-sdk', () => ({
    Pair: class Pair {},
  }))

  await jest.unstable_mockModule('@laotl5342/v3-sdk', () => ({
    Pool: MockV3Pool,
  }))

  await jest.unstable_mockModule('@uniswap/v4-sdk', () => ({
    Pool: class V4Pool {},
  }))

  ;({ sorSwapRouteToUraRoute } = await import('./sorSwapRouteToUraRoute.js'))
  ;({ Protocol } = await import('@laotl5342/router-sdk'))
})

describe('sorSwapRouteToUraRoute', () => {
  it('maps v3 route to URA route structure', () => {
    const tokenA = {
      wrapped: { chainId: 1, address: '0xaaa', symbol: 'AAA', decimals: 18 },
      equals: (other: any) => other?.address === '0xaaa',
    }
    const tokenB = {
      wrapped: { chainId: 1, address: '0xbbb', symbol: 'BBB', decimals: 6 },
      equals: (other: any) => other?.address === '0xbbb',
    }
    const pool = new MockV3Pool(tokenA)
    const swapRoute = {
      route: [
        {
          protocol: Protocol.V3,
          route: { pools: [pool] },
          amount: { quotient: { toString: () => '100' } },
          quote: { quotient: { toString: () => '200' } },
          tokenPath: [tokenA, tokenB],
        },
      ],
    } as any

    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.routeString).toBe('route-string')
    expect(out.route).toHaveLength(1)
    expect(out.route[0]).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v3-pool')
    expect(out.route[0][0].tokenIn.address).toBe('0xaaa')
    expect(out.route[0][0].tokenOut.address).toBe('0xbbb')
  })

  it('maps v3 pool-like object even when instanceof check does not match', () => {
    const tokenA = {
      wrapped: { chainId: 1, address: '0xaaa', symbol: 'AAA', decimals: 18 },
      equals: (other: any) => other?.address === '0xaaa',
    }
    const tokenB = {
      wrapped: { chainId: 1, address: '0xbbb', symbol: 'BBB', decimals: 6 },
      equals: (other: any) => other?.address === '0xbbb',
    }
    const poolLike = {
      token0: { address: '0xaaa' },
      token1: { address: '0xbbb' },
      fee: 3000,
      liquidity: { toString: () => '123' },
      sqrtRatioX96: { toString: () => '456' },
      tickCurrent: 789,
    }
    const swapRoute = {
      route: [
        {
          protocol: Protocol.V3,
          route: { pools: [poolLike] },
          amount: { quotient: { toString: () => '100' } },
          quote: { quotient: { toString: () => '200' } },
          tokenPath: [tokenA, tokenB],
        },
      ],
    } as any

    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.route).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v3-pool')
    if (out.route[0][0].type === 'v3-pool') {
      expect(out.route[0][0].fee).toBe('3000')
    }
  })

  it('drops unsupported sub-route and keeps valid sub-route (controlled fallback)', () => {
    const badPool = { not: 'supported' }
    const tokenA = {
      wrapped: { chainId: 1, address: '0xaaa', symbol: 'AAA', decimals: 18 },
      equals: (other: any) => other?.address === '0xaaa',
    }
    const tokenB = {
      wrapped: { chainId: 1, address: '0xbbb', symbol: 'BBB', decimals: 6 },
      equals: (other: any) => other?.address === '0xbbb',
    }
    const goodPool = new MockV3Pool(tokenA)
    const swapRoute = {
      route: [
        {
          protocol: Protocol.V3,
          route: { pools: [badPool] },
          amount: { quotient: { toString: () => '1' } },
          quote: { quotient: { toString: () => '2' } },
          tokenPath: [{ wrapped: {} }, { wrapped: {} }],
        },
        {
          protocol: Protocol.V3,
          route: { pools: [goodPool] },
          amount: { quotient: { toString: () => '100' } },
          quote: { quotient: { toString: () => '200' } },
          tokenPath: [tokenA, tokenB],
        },
      ],
    } as any
    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.route).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v3-pool')
  })

  it('throws structured error when all sub-routes are unsupported', () => {
    const badPool = { not: 'supported', poolType: 'UnknownPool' }
    const swapRoute = {
      route: [
        {
          protocol: Protocol.V3,
          route: { pools: [badPool] },
          amount: { quotient: { toString: () => '1' } },
          quote: { quotient: { toString: () => '2' } },
          tokenPath: [{ wrapped: {} }, { wrapped: {} }],
        },
      ],
    } as any
    expect(() => sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')).toThrow(/dropped all sub-routes/)
    try {
      sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    } catch (e: any) {
      const message = String(e?.message ?? e)
      expect(message).toContain('sample=')
      expect(message).toMatch(/constructorName|poolType/)
    }
  })
})
