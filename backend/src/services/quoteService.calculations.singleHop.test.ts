import { BigNumber } from '@ethersproject/bignumber'
import { describe, expect, it } from '@jest/globals'

import type { PoolInfo } from './quoteService.types.js'
import {
  calculateSingleHopQuote,
  calculateV3Output,
  isPositive,
  resolveHopTokenDecimals,
} from './quoteService.calculations.js'

const BASE_CHAIN_ID = 8453
const WETH_BASE = '0x4200000000000000000000000000000000000006'
const CBTC = '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf'

/** cbBTC (token0) / WETH (token1)：reverse swap，sqrt 反转路径 */
function makeReverseV3Pool(sqrtPrice: string): PoolInfo {
  return {
    id: `${CBTC}-${WETH_BASE}-3000`,
    token0: { id: CBTC, decimals: 8, symbol: 'cbBTC', name: 'Coinbase Wrapped BTC' },
    token1: { id: WETH_BASE, decimals: 18, symbol: 'WETH', name: 'Wrapped Ether' },
    feeTier: '3000',
    liquidity: '1000000000000000000000000',
    sqrtPrice,
    tick: '0',
    token0Price: '1',
    token1Price: '1',
    totalValueLockedUSD: '1000000',
  }
}

/** Base 链上 WETH 地址 < cbBTC，WETH 为 token0：forward swap，sqrtPrice 小导致 price 整数下溢为 0 */
function makeForwardWethToken0Pool(sqrtPrice: string): PoolInfo {
  return {
    id: `${WETH_BASE}-${CBTC}-3000`,
    token0: { id: WETH_BASE, decimals: 18, symbol: 'WETH', name: 'Wrapped Ether' },
    token1: { id: CBTC, decimals: 8, symbol: 'cbBTC', name: 'Coinbase Wrapped BTC' },
    feeTier: '3000',
    liquidity: '1000000000000000000000000',
    sqrtPrice,
    tick: '0',
    token0Price: '1',
    token1Price: '1',
    totalValueLockedUSD: '1000000',
  }
}

describe('resolveHopTokenDecimals (pool vs request)', () => {
  it('should use pool decimals when request claims 18 for an 8-dec pool token', () => {
    expect(resolveHopTokenDecimals(8, 18)).toBe(8)
  })

  it('should use request decimals when pool metadata wrongly stores 18 for a 9-dec token', () => {
    expect(resolveHopTokenDecimals(18, 9)).toBe(9)
  })

  it('should prefer request when both are explicit non-18 and disagree', () => {
    expect(resolveHopTokenDecimals(6, 8)).toBe(8)
  })

  it('should fall back to request when pool decimals are invalid', () => {
    expect(resolveHopTokenDecimals(Number.NaN, 8)).toBe(8)
  })
})

describe('calculateSingleHopQuote V3 reverse swap (frontend/backend quote contract)', () => {
  it('should return positive quote for WETH→cbBTC when raw sqrtPrice is too small for naive price math', () => {
    const pool = makeReverseV3Pool('4295128740')
    const amountIn = BigNumber.from('1000000000000000000')

    const naiveQuote = calculateV3Output(
      amountIn,
      pool.sqrtPrice,
      pool.liquidity,
      pool.feeTier,
      18,
      8,
      true,
      true
    )
    expect(naiveQuote.isZero()).toBe(true)

    const quote = calculateSingleHopQuote(
      pool,
      true,
      WETH_BASE,
      18,
      CBTC,
      8,
      amountIn,
      true,
      BASE_CHAIN_ID
    )
    expect(isPositive(quote)).toBe(true)
  })

  it('should return positive quote for WETH→cbBTC when WETH is token0 and price integer rounds to zero', () => {
    const pool = makeForwardWethToken0Pool('4370000000000000000000000')
    const amountIn = BigNumber.from('6000000000000000000')

    const price = BigNumber.from(pool.sqrtPrice)
      .mul(pool.sqrtPrice)
      .div(BigNumber.from(2).pow(96))
      .div(BigNumber.from(2).pow(96))
    expect(price.isZero()).toBe(true)

    const quote = calculateSingleHopQuote(
      pool,
      true,
      WETH_BASE,
      18,
      CBTC,
      8,
      amountIn,
      true,
      BASE_CHAIN_ID
    )
    expect(isPositive(quote)).toBe(true)
  })

  it('should prefer pool 8-dec metadata over request 18 for WETH→cbBTC (no 10^10 inflation)', () => {
    const pool = makeForwardWethToken0Pool('4370000000000000000000000')
    const amountIn = BigNumber.from('8000000000000000000') // 8 ETH

    const withWrongRequestDecimals = calculateSingleHopQuote(
      pool,
      true,
      WETH_BASE,
      18,
      CBTC,
      18, // poisoned getTokenInfo fallback — must not win over pool.token1.decimals=8
      amountIn,
      true,
      BASE_CHAIN_ID,
    )
    const withPoolAlignedRequest = calculateSingleHopQuote(
      pool,
      true,
      WETH_BASE,
      18,
      CBTC,
      8,
      amountIn,
      true,
      BASE_CHAIN_ID,
    )

    expect(isPositive(withWrongRequestDecimals)).toBe(true)
    expect(withWrongRequestDecimals.eq(withPoolAlignedRequest)).toBe(true)
    // Human amount at 8 decimals must stay far below the 10^10-inflated UI (~3e6 cbBTC)
    const humanAt8 = Number(withWrongRequestDecimals.toString()) / 1e8
    expect(humanAt8).toBeLessThan(1000)
  })
})
