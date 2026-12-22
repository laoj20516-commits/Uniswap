/**
 * limit_market_price production path: shared utilities math + orderUtils wiring.
 *
 * 运行：yarn test --testPathPattern=quoteService\\.orderUtils\\.limitMarketPrice
 *
 * USDC→ETH LIMIT_ORDER resolves decimals via local native/stablecoin tables
 * (`resolveLimitOrderTokenDisplay`) — no GraphQL/RPC hang under full-suite load.
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import {
  buildClassicReferenceAmounts,
  resolveLimitOrderOutputAmountRaw,
} from 'utilities/src/tradingApi/limitOrderMarketPriceLogic.js'
import type { ClassicQuoteData, QuoteRequest } from './quoteService.types.js'

jest.mock('./quoteService.blockchain.js', () => {
  const { BigNumber: BN } = require('@ethersproject/bignumber')
  return {
    getGasPrice: jest.fn(() => Promise.resolve(BN.from('1000000000000000000'))),
    getTokenInfo: jest.fn(() =>
      Promise.reject(new Error('getTokenInfo should not be called for USDC/native LIMIT_ORDER resolve')),
    ),
  }
})

import {
  generateLimitOrderQuote,
  resolveLimitOrderTokenDisplay,
} from './quoteService.orderUtils.js'
import * as blockchain from './quoteService.blockchain.js'

function createClassicQuoteForLimitMarketPrice(
  overrides: Pick<ClassicQuoteData, 'amount' | 'quote' | 'amountDecimals' | 'quoteDecimals'>,
): ClassicQuoteData {
  return {
    blockNumber: '0',
    amount: overrides.amount,
    amountDecimals: overrides.amountDecimals,
    quote: overrides.quote,
    quoteDecimals: overrides.quoteDecimals,
    quoteGasAdjusted: overrides.quote,
    quoteGasAdjustedDecimals: overrides.quoteDecimals,
    route: [],
    routeString: '',
    requestId: 'req-limit-mp',
    quoteId: 'q-limit-mp',
  }
}

describe('limit_market_price production path', () => {
  describe('shared limitOrderMarketPriceLogic (utilities)', () => {
    it('should match orderUtils EXACT_OUTPUT USDC→ETH contract', () => {
      const classicAmount = '1000000000000000000'
      const classicQuote = '2106000000'
      expect(
        resolveLimitOrderOutputAmountRaw({
          tradeType: 'EXACT_OUTPUT',
          syncAmountsWithClassic: true,
          requestAmount: classicAmount,
          classicAmount,
          classicQuote,
          limitPrice: '0',
          inputDecimals: 6,
          outputDecimals: 18,
        }),
      ).toBe(classicAmount)
      expect(buildClassicReferenceAmounts('EXACT_OUTPUT', classicAmount, classicQuote)).toEqual({
        inputRaw: classicQuote,
        outputRaw: classicAmount,
      })
    })
  })

  describe('resolveLimitOrderTokenDisplay', () => {
    it('should resolve native 0x000… and mainnet USDC from local tables without getTokenInfo', async () => {
      const native = await resolveLimitOrderTokenDisplay(
        '0x0000000000000000000000000000000000000000',
        1,
      )
      const usdc = await resolveLimitOrderTokenDisplay(
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        1,
      )
      expect(native).toEqual(expect.objectContaining({ decimals: 18, symbol: 'ETH' }))
      expect(usdc).toEqual(expect.objectContaining({ decimals: 6 }))
      expect(blockchain.getTokenInfo).not.toHaveBeenCalled()
    })
  })

  describe('generateLimitOrderQuote wiring', () => {
    beforeEach(() => {
      const { BigNumber: BN } = require('@ethersproject/bignumber')
      jest.mocked(blockchain.getGasPrice).mockReset()
      jest.mocked(blockchain.getGasPrice).mockImplementation(() => Promise.resolve(BN.from('1000000000000000000')))
      jest.mocked(blockchain.getTokenInfo).mockReset()
      jest.mocked(blockchain.getTokenInfo).mockImplementation(() =>
        Promise.reject(new Error('getTokenInfo should not be called for USDC/native LIMIT_ORDER resolve')),
      )
    })

    it('should return classicReferenceAmounts when limitPrice is 0 on EXACT_OUTPUT', async () => {
      const classicQuote = createClassicQuoteForLimitMarketPrice({
        amount: '1000000000000000000',
        quote: '2106000000',
        amountDecimals: '18',
        quoteDecimals: '6',
      })

      const request: QuoteRequest = {
        tokenIn: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        tokenInChainId: 1,
        tokenOut: '0x0000000000000000000000000000000000000000',
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_OUTPUT',
        configs: [{ routingType: 'LIMIT_ORDER' }],
      }

      const result = await generateLimitOrderQuote(
        request,
        classicQuote,
        '0xAAAA44272dc658575Ba38f43C438447dDED45358',
        '0',
        { syncAmountsWithClassic: true },
      )

      expect(result.classicReferenceAmounts).toEqual({
        inputRaw: '2106000000',
        outputRaw: '1000000000000000000',
      })
      expect(result.output).toBeDefined()
      expect(result.output?.amount).toBe('1000000000000000000')
      expect(result.limitPrice).toBe('0')
      expect(result.midPriceFormatted).toBe('0.000474834')
      expect(result.midPriceFormattedInverted).toBe('2106')
      expect(blockchain.getTokenInfo).not.toHaveBeenCalled()
      expect(blockchain.getGasPrice).toHaveBeenCalledWith(1)
    })

    it('should use tokenIn/tokenOut mid axis when classic mid is 0 on WBTC→ETH EXACT_OUTPUT', async () => {
      jest.mocked(blockchain.getTokenInfo).mockImplementation((token: string) => {
        if (token.toLowerCase() === '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599') {
          return Promise.resolve({ decimals: 8, symbol: 'WBTC', name: 'Wrapped BTC' })
        }
        return Promise.reject(new Error('getTokenInfo should not be called except WBTC'))
      })

      const classicQuote = createClassicQuoteForLimitMarketPrice({
        amount: '1000000000000000000',
        quote: '2955679',
        amountDecimals: '18',
        quoteDecimals: '8',
      })
      classicQuote.midPriceFormatted = '0'

      const request: QuoteRequest = {
        tokenIn: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
        tokenInChainId: 1,
        tokenOut: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_OUTPUT',
        configs: [{ routingType: 'LIMIT_ORDER' }],
      }

      const result = await generateLimitOrderQuote(
        request,
        classicQuote,
        '0xAAAA44272dc658575Ba38f43C438447dDED45358',
        '3181967155735018503139',
        { syncAmountsWithClassic: true },
      )

      expect(result.classicReferenceAmounts).toEqual({
        inputRaw: '2955679',
        outputRaw: '1000000000000000000',
      })
      expect(result.midPriceFormatted).toBe('33.8332')
      expect(result.midPriceFormattedInverted).toBe('0.0295568')
    })
  })
})
