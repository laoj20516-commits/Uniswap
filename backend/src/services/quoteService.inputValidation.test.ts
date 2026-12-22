/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toEqual: (expected: any) => void
  toBeUndefined: () => void
  rejects: { toThrow: (msg?: string) => Promise<void> }
}

import { computeClassicMarketPrice, generateQuote } from './quoteService.js'

describe('quoteService input validation and market price', () => {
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
