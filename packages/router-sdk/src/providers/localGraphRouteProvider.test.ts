import { CurrencyAmount, Ether, Token, TradeType, WETH9, sqrt } from '@laotl5342/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import { encodeSqrtRatioX96, FeeAmount, nearestUsableTick, Pool, TickMath, TICK_SPACINGS } from '@laotl5342/v3-sdk'
import JSBI from 'jsbi'
import { LocalGraphRouteProvider } from './localGraphRouteProvider'

import { describe, expect, it } from '@jest/globals'

describe('LocalGraphRouteProvider', () => {
  const chainId = 1
  const ETHER = Ether.onChain(chainId)
  const WETH = WETH9[chainId]
  const token0 = new Token(chainId, '0x0000000000000000000000000000000000000001', 18, 't0', 'token0')
  const token1 = new Token(chainId, '0x0000000000000000000000000000000000000002', 18, 't1', 'token1')
  const token2 = new Token(chainId, '0x0000000000000000000000000000000000000003', 18, 't2', 'token2')

  function makePool(
    reserve0: CurrencyAmount<Token>,
    reserve1: CurrencyAmount<Token>,
    feeAmount: FeeAmount = FeeAmount.MEDIUM
  ) {
    const sqrtRatioX96 = encodeSqrtRatioX96(reserve1.quotient, reserve0.quotient)
    const liquidity = sqrt(JSBI.multiply(reserve0.quotient, reserve1.quotient))
    return new Pool(
      reserve0.currency,
      reserve1.currency,
      feeAmount,
      sqrtRatioX96,
      liquidity,
      TickMath.getTickAtSqrtRatio(sqrtRatioX96),
      [
        {
          index: nearestUsableTick(TickMath.MIN_TICK, TICK_SPACINGS[feeAmount]),
          liquidityNet: liquidity,
          liquidityGross: liquidity,
        },
        {
          index: nearestUsableTick(TickMath.MAX_TICK, TICK_SPACINGS[feeAmount]),
          liquidityNet: JSBI.multiply(liquidity, JSBI.BigInt(-1)),
          liquidityGross: liquidity,
        },
      ]
    )
  }

  function makePair(tokenA: Token, tokenB: Token, reserveA: number, reserveB: number) {
    return new Pair(
      CurrencyAmount.fromRawAmount(tokenA, JSBI.BigInt(reserveA)),
      CurrencyAmount.fromRawAmount(tokenB, JSBI.BigInt(reserveB))
    )
  }

  it('finds an exact-input mixed route through an arbitrary bridge token', async () => {
    const pair0_1 = makePair(token0, token1, 100000, 100000)
    const pool1_2 = makePool(
      CurrencyAmount.fromRawAmount(token1, JSBI.BigInt(100000)),
      CurrencyAmount.fromRawAmount(token2, JSBI.BigInt(150000))
    )

    const provider = new LocalGraphRouteProvider({
      chainId,
      pools: [pair0_1, pool1_2],
      maxHops: 2,
    })

    const result = await provider.getRoute(
      CurrencyAmount.fromRawAmount(token0, JSBI.BigInt(10000)),
      token2,
      TradeType.EXACT_INPUT
    )

    expect(result).not.toBeNull()
    expect(result?.tradeType).toBe(TradeType.EXACT_INPUT)
    expect(result?.swaps[0].route.path).toEqual([token0, token1, token2])
    expect(result?.swaps[0].route.pools).toEqual([pair0_1, pool1_2])
  })

  it('respects maxHops when the bridge path is longer than allowed', async () => {
    const pair0_1 = makePair(token0, token1, 100000, 100000)
    const pool1_2 = makePool(
      CurrencyAmount.fromRawAmount(token1, JSBI.BigInt(100000)),
      CurrencyAmount.fromRawAmount(token2, JSBI.BigInt(150000))
    )

    const provider = new LocalGraphRouteProvider({
      chainId,
      pools: [pair0_1, pool1_2],
      maxHops: 1,
    })

    const result = await provider.getRoute(
      CurrencyAmount.fromRawAmount(token0, JSBI.BigInt(10000)),
      token2,
      TradeType.EXACT_INPUT
    )

    expect(result).toBeNull()
  })

  it('supports native exact-input routing by traversing wrapped native pools', async () => {
    const pairWeth0 = makePair(WETH, token0, 100000, 100000)
    const pool0_2 = makePool(
      CurrencyAmount.fromRawAmount(token0, JSBI.BigInt(100000)),
      CurrencyAmount.fromRawAmount(token2, JSBI.BigInt(150000))
    )

    const provider = new LocalGraphRouteProvider({
      chainId,
      pools: [pairWeth0, pool0_2],
      maxHops: 2,
    })

    const result = await provider.getRoute(
      CurrencyAmount.fromRawAmount(ETHER, JSBI.BigInt(10000)),
      token2,
      TradeType.EXACT_INPUT
    )

    expect(result).not.toBeNull()
    expect(result?.inputAmount.currency).toEqual(ETHER)
    expect(result?.outputAmount.currency).toEqual(token2)
    expect(result?.swaps[0].route.path).toEqual([WETH, token0, token2])
  })

  it('finds an exact-output mixed route through an arbitrary bridge token', async () => {
    const pair0_1 = makePair(token0, token1, 100000, 100000)
    const pool1_2 = makePool(
      CurrencyAmount.fromRawAmount(token1, JSBI.BigInt(100000)),
      CurrencyAmount.fromRawAmount(token2, JSBI.BigInt(150000))
    )

    const provider = new LocalGraphRouteProvider({
      chainId,
      pools: [pair0_1, pool1_2],
    })

    const result = await provider.getRoute(
      CurrencyAmount.fromRawAmount(token2, JSBI.BigInt(10000)),
      token0,
      TradeType.EXACT_OUTPUT
    )

    expect(result).not.toBeNull()
    expect(result?.tradeType).toBe(TradeType.EXACT_OUTPUT)
    expect(result?.swaps[0].route.path).toEqual([token0, token1, token2])
    expect(result?.outputAmount.currency).toEqual(token2)
  })
})
