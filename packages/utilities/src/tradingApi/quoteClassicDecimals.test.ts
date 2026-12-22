import { BigNumber } from '@ethersproject/bignumber'
import type { TradingApiRoutePool } from '@uniswap/trading-api-route-types'
import {
  quoteDecimalsFromRouteHops,
  resolveClassicQuoteDecimalsForLimitPrice,
} from 'utilities/src/tradingApi/quoteClassicDecimals.js'

describe('quoteClassicDecimals', () => {
  const hop: TradingApiRoutePool = {
    type: 'v3-pool',
    tokenIn: {
      address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      chainId: 1,
      symbol: 'WETH',
      decimals: '18',
    },
    tokenOut: {
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      chainId: 1,
      symbol: 'USDC',
      decimals: '6',
    },
    sqrtRatioX96: '0',
    liquidity: '0',
    tickCurrent: '0',
    fee: '3000',
  }
  const route = [[hop]]

  it('should read quote decimals from last hop tokenOut on EXACT_INPUT', () => {
    expect(quoteDecimalsFromRouteHops(route, true)).toBe(6)
  })

  it('should fix limitPrice when classic.quoteDecimals is 18 but USDC output is 6', () => {
    const classic = {
      amount: '1000000000000000000',
      quote: '2106563416',
      amountDecimals: '18',
      quoteDecimals: '18',
      route,
    }
    const { dIn, dOut } = resolveClassicQuoteDecimalsForLimitPrice(classic, 'EXACT_INPUT', 18, 18)
    expect(dIn).toBe(18)
    expect(dOut).toBe(6)
    const amountBN = BigNumber.from(classic.amount)
    const quoteBN = BigNumber.from(classic.quote)
    const limitPrice = quoteBN
      .mul(BigNumber.from(10).pow(dIn))
      .div(amountBN.mul(BigNumber.from(10).pow(dOut)))
    expect(limitPrice.toString()).toBe('2106')
  })
})
