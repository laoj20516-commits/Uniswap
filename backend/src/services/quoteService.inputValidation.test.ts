/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from '@jest/globals'

import {
  buildClassicQuoteLegs,
  computeClassicMarketPrice,
  generateQuote,
  synthesizeQuoteAmountFromDerivedETH,
  synthesizeQuoteAmountFromUsdPrices,
} from './quoteService.js'

describe('quoteService input validation and market price', () => {
  it('buildClassicQuoteLegs maps EXACT_OUTPUT amounts to tokenIn/tokenOut legs', () => {
    const legs = buildClassicQuoteLegs({
      tradeType: 'EXACT_OUTPUT',
      tokenIn: '0xusdp',
      tokenOut: '0xusdc',
      swapper: '0xswapper',
      amount: '1000000',
      quote: '999000000000000000',
    })
    expect(legs.input).toEqual({ token: '0xusdp', amount: '999000000000000000' })
    expect(legs.output).toEqual({
      token: '0xusdc',
      amount: '1000000',
      recipient: '0xswapper',
    })
  })

  it('synthesizeQuoteAmountFromUsdPrices computes EXACT_OUTPUT input from USD prices', () => {
    const out = synthesizeQuoteAmountFromUsdPrices({
      amount: '1000000',
      isExactInput: false,
      tokenInDecimals: 18,
      tokenOutDecimals: 6,
      priceInUSD: 1,
      priceOutUSD: 1,
    })
    expect(out).toBe('1000000000000000000')
  })

  it('synthesizeQuoteAmountFromUsdPrices returns null when prices are missing', () => {
    expect(
      synthesizeQuoteAmountFromUsdPrices({
        amount: '1000000',
        isExactInput: false,
        tokenInDecimals: 18,
        tokenOutDecimals: 6,
        priceInUSD: 0,
        priceOutUSD: 1,
      }),
    ).toBeNull()
  })

  it('synthesizeQuoteAmountFromDerivedETH computes EXACT_OUTPUT input from derivedETH ratio', () => {
    const out = synthesizeQuoteAmountFromDerivedETH({
      amount: '1000000',
      isExactInput: false,
      tokenInDecimals: 18,
      tokenOutDecimals: 6,
      fromDerivedETH: 1,
      toDerivedETH: 1,
    })
    expect(out).toBe('1000000000000000000')
  })

  it('synthesizeQuoteAmountFromDerivedETH returns null when derivedETH is missing', () => {
    expect(
      synthesizeQuoteAmountFromDerivedETH({
        amount: '1000000',
        isExactInput: false,
        tokenInDecimals: 18,
        tokenOutDecimals: 6,
        fromDerivedETH: 0,
        toDerivedETH: 1,
      }),
    ).toBeNull()
  })

  it('computeClassicMarketPrice returns undefined when amount is 0', () => {
    const out = computeClassicMarketPrice({
      amount: '0',
      quote: '100',
      tokenInChainId: 1,
      tokenOutChainId: 1,
      tokenIn: '0x1',
      tokenOut: '0x2',
      tokenInDecimals: 18,
      tokenOutDecimals: 6,
    })
    expect(out).toBeUndefined()
  })

  it('computeClassicMarketPrice computes raw quote per 1 base token', () => {
    const out = computeClassicMarketPrice({
      amount: '1000000000000000000',
      quote: '2500000000',
      tokenInChainId: 1,
      tokenOutChainId: 1,
      tokenIn: '0x1',
      tokenOut: '0x2',
      tokenInDecimals: 18,
      tokenOutDecimals: 6,
    })
    expect(out).toEqual({
      baseToken: { chainId: 1, address: '0x1', decimals: 18 },
      quoteToken: { chainId: 1, address: '0x2', decimals: 6 },
      pricePerBaseUnitRaw: '2500000000',
    })
  })

  it('generateQuote throws on missing required params', async () => {
    await expect(
      generateQuote({
        tokenIn: '',
        tokenInChainId: 1,
        tokenOut: '',
        tokenOutChainId: 1,
        amount: '',
        type: 'EXACT_INPUT',
        configs: [],
      } as any),
    ).rejects.toThrow('Missing required parameters')
  })

  it('generateQuote throws on non-positive amount', async () => {
    await expect(
      generateQuote({
        tokenIn: '0x1',
        tokenInChainId: 1,
        tokenOut: '0x2',
        tokenOutChainId: 1,
        amount: '0',
        type: 'EXACT_INPUT',
        configs: [],
      } as any),
    ).rejects.toThrow('Amount must be greater than 0')
  })

  it('generateQuote throws on invalid trade type', async () => {
    await expect(
      generateQuote({
        tokenIn: '0x1',
        tokenInChainId: 1,
        tokenOut: '0x2',
        tokenOutChainId: 1,
        amount: '1',
        type: 'INVALID',
        configs: [],
      } as any),
    ).rejects.toThrow('Invalid trade type')
  })
})
