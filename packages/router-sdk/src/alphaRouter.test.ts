import { describe, expect, it } from '@jest/globals'
import { Currency, CurrencyAmount, Ether, Percent, Token, TradeType, WETH9, sqrt } from '@laotl5342/sdk-core'
import JSBI from 'jsbi'
import { Pair, Route as V2RouteSDK, Trade as V2Trade } from '@laotl5342/v2-sdk'
import {
  FeeAmount,
  Pool,
  Route as V3RouteSDK,
  TickMath,
  TICK_SPACINGS,
  encodeSqrtRatioX96,
  Trade as V3Trade,
  nearestUsableTick,
} from '@laotl5342/v3-sdk'
import { MixedRouteSDK } from './entities/mixedRoute/route.js'
import { MixedRouteTrade } from './entities/mixedRoute/trade.js'
import { AlphaRouter, AlphaRouterConfig, IRouteProvider, SwapRoute, SwapType } from './alphaRouter.js'
import type { SwapOptions } from './alphaRouter.js'

describe('AlphaRouter', () => {
  const chainId = 1
  const ETHER = Ether.onChain(chainId)
  const WETH = WETH9[chainId]
  const token0 = new Token(chainId, '0x0000000000000000000000000000000000000001', 18, 't0', 'token0')
  const token1 = new Token(chainId, '0x0000000000000000000000000000000000000002', 18, 't1', 'token1')
  const swapOptions: SwapOptions = {
    type: SwapType.SWAP_ROUTER_02,
    slippageTolerance: new Percent(1, 100),
  }

  function makeV3Pool(tokenA: Token, tokenB: Token, reserveA: number, reserveB: number): Pool {
    const amountA = CurrencyAmount.fromRawAmount(tokenA, JSBI.BigInt(reserveA))
    const amountB = CurrencyAmount.fromRawAmount(tokenB, JSBI.BigInt(reserveB))
    const sqrtRatioX96 = encodeSqrtRatioX96(amountB.quotient, amountA.quotient)
    const liquidity = sqrt(JSBI.multiply(amountA.quotient, amountB.quotient))
    const tickLower = nearestUsableTick(TickMath.MIN_TICK, TICK_SPACINGS[FeeAmount.MEDIUM])
    const tickUpper = nearestUsableTick(TickMath.MAX_TICK, TICK_SPACINGS[FeeAmount.MEDIUM])

    return new Pool(
      amountA.currency,
      amountB.currency,
      FeeAmount.MEDIUM,
      sqrtRatioX96,
      liquidity,
      TickMath.getTickAtSqrtRatio(sqrtRatioX96),
      [
        {
          index: tickLower,
          liquidityNet: liquidity,
          liquidityGross: liquidity,
        },
        {
          index: tickUpper,
          liquidityNet: JSBI.multiply(liquidity, JSBI.BigInt(-1)),
          liquidityGross: liquidity,
        },
      ]
    )
  }

  function makeV2Pair(tokenA: Token, tokenB: Token, reserveA: number, reserveB: number): Pair {
    return new Pair(
      CurrencyAmount.fromRawAmount(tokenA, JSBI.BigInt(reserveA)),
      CurrencyAmount.fromRawAmount(tokenB, JSBI.BigInt(reserveB))
    )
  }

  function createMockProvider(overrides: Partial<AlphaRouterConfig['provider']> = {}): AlphaRouterConfig['provider'] {
    return {
      async getBlockNumber() {
        return 123
      },
      async getGasPrice() {
        return 10n ** 9n // 1 gwei
      },
      ...overrides
    }
  }

  it('returns null from route() when no routeProvider is configured', async () => {
    const router = new AlphaRouter({
      chainId,
      provider: createMockProvider()
    })

    const amountIn = CurrencyAmount.fromRawAmount(ETHER, JSBI.BigInt('1000000000000000000')) // 1 ETH

    const result = await router.route(
      amountIn,
      token1,
      TradeType.EXACT_INPUT,
      swapOptions
    )

    expect(result).toBeNull()
  })

  it('delegates to routeProvider when configured and builds SwapRoute with methodParameters', async () => {
    const amountIn = CurrencyAmount.fromRawAmount(ETHER, JSBI.BigInt('1000000000000000000')) // 1 ETH
    const pool = makeV3Pool(WETH, token1, 100_000, 200_000)
    const route = new V3RouteSDK([pool], WETH, token1)
    const v3Trade = await V3Trade.fromRoute(route, amountIn.wrapped, TradeType.EXACT_INPUT)

    const mockRouteProvider: IRouteProvider = {
      async getRoute(amount: CurrencyAmount<Currency>, quoteCurrency: Currency, tradeType: TradeType) {
        expect(amount.currency).toEqual(ETHER)
        expect(quoteCurrency).toEqual(token1)
        expect(tradeType).toBe(TradeType.EXACT_INPUT)
        return v3Trade
      }
    }

    const router = new AlphaRouter({
      chainId,
      provider: createMockProvider(),
      routeProvider: mockRouteProvider
    })

    const result = await router.route(
      amountIn,
      token1,
      TradeType.EXACT_INPUT,
      swapOptions
    )

    expect(result).not.toBeNull()
    const routeResult = result as SwapRoute
    expect(routeResult.quote.currency).toEqual(token1)
    expect(routeResult.methodParameters).toBeDefined()
    expect(routeResult.methodParameters?.to).toBe(router['swapRouterAddress'])
    expect(routeResult.route.length).toBeGreaterThan(0)
  })

  it('routeWithTrade builds gas-adjusted quote and gas price fields', async () => {
    const amountIn = CurrencyAmount.fromRawAmount(ETHER, JSBI.BigInt('1000000000000000000')) // 1 ETH
    const pool = makeV3Pool(WETH, token1, 100_000, 200_000)
    const route = new V3RouteSDK([pool], WETH, token1)
    const trade = await V3Trade.fromRoute(route, amountIn.wrapped, TradeType.EXACT_INPUT)

    const router = new AlphaRouter({
      chainId,
      provider: createMockProvider()
    })

    const result = await router.routeWithTrade(
      trade,
      swapOptions
    )

    expect(result.quote.currency).toEqual(trade.outputAmount.currency)
    expect(result.estimatedGasUsed.currency).toBeDefined()
    expect(result.gasPriceWei.currency).toBeDefined()
    expect(result.quoteGasAdjusted.lessThan(result.quote)).toBe(true)
  })

  it('respects custom swapRouterAddress override in methodParameters', async () => {
    const amountIn = CurrencyAmount.fromRawAmount(ETHER, JSBI.BigInt('1000000000000000000')) // 1 ETH
    const pool = makeV3Pool(WETH, token1, 100_000, 200_000)
    const route = new V3RouteSDK([pool], WETH, token1)
    const trade = await V3Trade.fromRoute(route, amountIn.wrapped, TradeType.EXACT_INPUT)

    const customAddress = '0x00000000000000000000000000000000000000AA'

    const router = new AlphaRouter({
      chainId,
      provider: createMockProvider(),
      swapRouterAddress: customAddress
    })

    const result = await router.routeWithTrade(
      trade,
      swapOptions
    )

    expect(result.methodParameters).toBeDefined()
    expect(result.methodParameters?.to).toBe(customAddress)
  })

  it('populates USD gas estimation when getNativeTokenPriceUsd and usdToken are provided', async () => {
    const amountIn = CurrencyAmount.fromRawAmount(ETHER, JSBI.BigInt('1000000000000000000')) // 1 ETH
    const pool = makeV3Pool(WETH, token1, 100_000, 200_000)
    const route = new V3RouteSDK([pool], WETH, token1)
    const trade = await V3Trade.fromRoute(route, amountIn.wrapped, TradeType.EXACT_INPUT)

    const usdToken = new Token(chainId, '0x00000000000000000000000000000000000000FF', 6, 'USDC', 'USD Coin')

    const router = new AlphaRouter({
      chainId,
      provider: createMockProvider(),
      getNativeTokenPriceUsd: async () => 2000, // 1 ETH = 2000 USD
      usdToken
    })

    const result = await router.routeWithTrade(
      trade,
      swapOptions
    )

    expect(result.estimatedGasUsedUSD.currency).toEqual(usdToken)
    expect(result.estimatedGasUsedUSDValue).toBeDefined()
    expect(result.estimatedGasUsedUSDValue && result.estimatedGasUsedUSDValue).toBeGreaterThan(0)
  })

  it('expands MixedRouteTrade into mixed route items with correct type and path', async () => {
    const amountIn = CurrencyAmount.fromRawAmount(token0, JSBI.BigInt('1000'))
    // Build a simple mixed route: token0 -[V2]-> WETH -[V3]-> token1
    const v2Pair = makeV2Pair(token0, WETH, 100_000, 100_000)
    const v3Pool = makeV3Pool(WETH, token1, 100_000, 100_000)

    const mixedRoute = new MixedRouteSDK([v2Pair, v3Pool], token0, token1)
    const mixedTrade = await MixedRouteTrade.fromRoute(mixedRoute, amountIn, TradeType.EXACT_INPUT)

    const router = new AlphaRouter({
      chainId,
      provider: createMockProvider()
    })

    const result = await router.routeWithTrade(
      mixedTrade,
      swapOptions
    )

    expect(result.route.length).toBe(1)
    const item = result.route[0]
    expect(item.type).toBe('mixed')
    expect(item.path[0]).toEqual(token0)
    expect(item.path[item.path.length - 1]).toEqual(token1)
    expect(item.pools.length).toBe(2)
  })

  it('expands pure V2 Trade into v2 route items', async () => {
    const amountIn = CurrencyAmount.fromRawAmount(token0, JSBI.BigInt('1000'))
    const pair = makeV2Pair(token0, token1, 100_000, 200_000)
    const v2Route = new V2RouteSDK([pair], token0, token1)
    const v2Trade = new V2Trade(v2Route, amountIn, TradeType.EXACT_INPUT)

    const router = new AlphaRouter({
      chainId,
      provider: createMockProvider()
    })

    const result = await router.routeWithTrade(
      v2Trade,
      swapOptions
    )

    expect(result.route.length).toBe(1)
    const item = result.route[0]
    expect(item.type).toBe('v2')
    expect(item.path).toEqual([token0, token1])
    expect(item.pools).toEqual([pair])
  })
})

