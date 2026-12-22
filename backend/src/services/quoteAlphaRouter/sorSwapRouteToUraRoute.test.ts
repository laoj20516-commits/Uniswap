/**
 * 使用真实 @laotl5342/sdk-core Token、v2 Pair、v3 Pool；仅桩 SOR 的 getAddress / routeAmountsToString（稳定断言）。
 */
import { describe, expect, it, jest } from '@jest/globals'
import { CurrencyAmount, Token } from '@laotl5342/sdk-core'
import { Protocol } from '@laotl5342/router-sdk'
import { Pair } from '@laotl5342/v2-sdk'
import { FeeAmount, Pool as V3Pool, TickMath } from '@laotl5342/v3-sdk'

jest.mock('@uniswap/smart-order-router', () => {
  const actual = jest.requireActual('@uniswap/smart-order-router') as Record<string, unknown>
  return {
    ...actual,
    getAddress: (token: { address: string }) => token.address,
    routeAmountsToString: () => 'route-string',
  }
})

import {
  buildSorV2Route,
  buildSorV3Route,
  sorSwapRouteToUraRoute,
  swapRouteForClassicRouteMapperTests,
} from './sorSwapRouteToUraRoute.js'

/**
 * 无效池或非 `Pool` 实例无法满足 `new V3Route` 的不变量；映射逻辑只读 `.pools`。
 */
function v3RouteTestDouble(pools: unknown[]): { pools: unknown[] } {
  return { pools }
}

function v4RouteTestDouble(pools: unknown[]): { pools: unknown[] } {
  return { pools }
}

function createTestTokens(): { tokenA: Token; tokenB: Token } {
  // 合法 EIP-55 checksum；`computePoolAddress` / abi 编码会校验地址形态。
  const tokenA = new Token(1, '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', 18, 'WETH', 'WETH')
  const tokenB = new Token(1, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 6, 'USDC', 'USDC')
  return { tokenA, tokenB }
}

function createV3Pool(tokenA: Token, tokenB: Token): V3Pool {
  const tickCurrent = 0
  const sqrtRatioX96 = TickMath.getSqrtRatioAtTick(tickCurrent)
  return new V3Pool(tokenA, tokenB, FeeAmount.MEDIUM, sqrtRatioX96, 1000, tickCurrent)
}

function quotientPair(amountStr: string, quoteStr: string) {
  return {
    amount: { quotient: { toString: () => amountStr } },
    quote: { quotient: { toString: () => quoteStr } },
  }
}

describe('sorSwapRouteToUraRoute', () => {
  it('maps v2 route to URA route structure with pool address', () => {
    const { tokenA, tokenB } = createTestTokens()
    const pair = new Pair(
      CurrencyAmount.fromRawAmount(tokenA, '1000000000000000000'),
      CurrencyAmount.fromRawAmount(tokenB, '3000000000'),
    )
    const swapRoute = swapRouteForClassicRouteMapperTests([
      {
        protocol: Protocol.V2,
        route: buildSorV2Route([pair], tokenA, tokenB),
        ...quotientPair('100', '200'),
        tokenPath: [tokenA, tokenB],
      },
    ])
    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.route).toHaveLength(1)
    expect(out.route[0]).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v2-pool')
    const expectedPairAddr = Pair.getAddress(pair.token0, pair.token1)
    if (out.route[0][0].type === 'v2-pool') {
      expect(out.route[0][0].address?.toLowerCase()).toBe(expectedPairAddr.toLowerCase())
      expect(out.route[0][0].tokenIn.address).toBe(tokenA.wrapped.address)
      expect(out.route[0][0].tokenOut.address).toBe(tokenB.wrapped.address)
    }
  })

  it('maps duck-typed V2 pair when instanceof Pair fails (cross-package SOR copy)', () => {
    const { tokenA, tokenB } = createTestTokens()
    const reserve0 = CurrencyAmount.fromRawAmount(tokenA, '1000000000000000000')
    const reserve1 = CurrencyAmount.fromRawAmount(tokenB, '3000000000')
    // Mimic SOR-bundled Pair: own keys liquidityToken/tokenAmounts; getters for token*/reserve*.
    const pairLike = {
      liquidityToken: { address: '0x0000000000000000000000000000000000000001' },
      tokenAmounts: [reserve0, reserve1],
      get token0() {
        return tokenA
      },
      get token1() {
        return tokenB
      },
      get reserve0() {
        return reserve0
      },
      get reserve1() {
        return reserve1
      },
    }
    const swapRoute = swapRouteForClassicRouteMapperTests([
      {
        protocol: Protocol.V2,
        route: { pairs: [pairLike] },
        ...quotientPair('100', '200'),
        tokenPath: [tokenA, tokenB],
      },
    ])
    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.route).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v2-pool')
    if (out.route[0][0].type === 'v2-pool') {
      expect(out.route[0][0].reserve0.quotient).toBe('1000000000000000000')
      expect(out.route[0][0].reserve1.quotient).toBe('3000000000')
    }
  })

  it('maps v3 route to URA route structure', () => {
    const { tokenA, tokenB } = createTestTokens()
    const pool = createV3Pool(tokenA, tokenB)
    const swapRoute = swapRouteForClassicRouteMapperTests([
      {
        protocol: Protocol.V3,
        route: buildSorV3Route([pool], tokenA, tokenB),
        ...quotientPair('100', '200'),
        tokenPath: [tokenA, tokenB],
      },
    ])

    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.routeString).toBe('route-string')
    expect(out.route).toHaveLength(1)
    expect(out.route[0]).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v3-pool')
    expect(out.route[0][0].tokenIn.address).toBe(tokenA.wrapped.address)
    expect(out.route[0][0].tokenOut.address).toBe(tokenB.wrapped.address)
    const expectedPoolAddr = V3Pool.getAddress(tokenA, tokenB, FeeAmount.MEDIUM)
    if (out.route[0][0].type === 'v3-pool') {
      expect(out.route[0][0].address?.toLowerCase()).toBe(expectedPoolAddr.toLowerCase())
    }
  })

  it('maps v3 pool-like object even when instanceof check does not match', () => {
    const { tokenA, tokenB } = createTestTokens()
    const poolLike = {
      token0: { address: tokenA.address.toLowerCase() },
      token1: { address: tokenB.address.toLowerCase() },
      fee: 3000,
      liquidity: { toString: () => '123' },
      sqrtRatioX96: { toString: () => '456' },
      tickCurrent: 789,
    }
    const swapRoute = swapRouteForClassicRouteMapperTests([
      {
        protocol: Protocol.V3,
        route: v3RouteTestDouble([poolLike]),
        ...quotientPair('100', '200'),
        tokenPath: [tokenA, tokenB],
      },
    ])

    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.route).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v3-pool')
    if (out.route[0][0].type === 'v3-pool') {
      expect(out.route[0][0].fee).toBe('3000')
      const expectedPoolAddr = V3Pool.getAddress(tokenA, tokenB, FeeAmount.MEDIUM)
      expect(out.route[0][0].address?.toLowerCase()).toBe(expectedPoolAddr.toLowerCase())
    }
  })

  it('maps v4 pool-like object even when instanceof check does not match', () => {
    const { tokenA, tokenB } = createTestTokens()
    const poolLike = {
      poolId: '0x' + '11'.repeat(32),
      hooks: { toString: () => '0x0000000000000000000000000000000000000000' },
      tickSpacing: 60,
      fee: 3000,
      liquidity: { toString: () => '999' },
      sqrtRatioX96: { toString: () => '12345' },
      tickCurrent: 0,
      token0: tokenA,
      token1: tokenB,
    }
    const swapRoute = swapRouteForClassicRouteMapperTests([
      {
        protocol: Protocol.V4,
        route: v4RouteTestDouble([poolLike]),
        ...quotientPair('100', '200'),
        tokenPath: [tokenA, tokenB],
      },
    ])

    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.route).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v4-pool')
    if (out.route[0][0].type === 'v4-pool') {
      expect(out.route[0][0].address).toBe(poolLike.poolId)
      expect(out.route[0][0].fee).toBe('3000')
    }
  })

  it('drops unsupported sub-route and keeps valid sub-route (controlled fallback)', () => {
    const badPool = { not: 'supported' }
    const { tokenA, tokenB } = createTestTokens()
    const goodPool = createV3Pool(tokenA, tokenB)
    const swapRoute = swapRouteForClassicRouteMapperTests([
      {
        protocol: Protocol.V3,
        route: v3RouteTestDouble([badPool]),
        ...quotientPair('1', '2'),
        tokenPath: [tokenA, tokenB],
      },
      {
        protocol: Protocol.V3,
        route: buildSorV3Route([goodPool], tokenA, tokenB),
        ...quotientPair('100', '200'),
        tokenPath: [tokenA, tokenB],
      },
    ])
    const out = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    expect(out.route).toHaveLength(1)
    expect(out.route[0][0].type).toBe('v3-pool')
  })

  it('throws structured error when all sub-routes are unsupported', () => {
    const badPool = { not: 'supported', poolType: 'UnknownPool' }
    const { tokenA, tokenB } = createTestTokens()
    const swapRoute = swapRouteForClassicRouteMapperTests([
      {
        protocol: Protocol.V3,
        route: v3RouteTestDouble([badPool]),
        ...quotientPair('1', '2'),
        tokenPath: [tokenA, tokenB],
      },
    ])
    expect(() => sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')).toThrow(/dropped all sub-routes/)
    try {
      sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e)
      expect(message).toContain('sample=')
      expect(message).toMatch(/constructorName|poolType/)
    }
  })
})
