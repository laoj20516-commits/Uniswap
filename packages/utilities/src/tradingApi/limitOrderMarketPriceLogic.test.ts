import {
  assertLimitMarketPriceQuoteContract,
  buildClassicReferenceAmounts,
  computeIntegerLimitPriceRatio,
  computeLimitMarketMidStrings,
  resolveLimitOrderOutputAmountRaw,
} from 'utilities/src/tradingApi/limitOrderMarketPriceLogic'

describe('limitOrderMarketPriceLogic', () => {
  describe('computeIntegerLimitPriceRatio', () => {
    it('should truncate to 0 for USDC→ETH EXACT_OUTPUT (1 ETH out)', () => {
      const ratio = computeIntegerLimitPriceRatio({
        tradeType: 'EXACT_OUTPUT',
        amountRaw: '1000000000000000000',
        quoteRaw: '2106000000',
        dIn: 6,
        dOut: 18,
      })
      expect(ratio.isZero()).toBe(true)
    })
  })

  describe('resolveLimitOrderOutputAmountRaw', () => {
    it('should not divide by zero when syncAmountsWithClassic on EXACT_OUTPUT', () => {
      const output = resolveLimitOrderOutputAmountRaw({
        tradeType: 'EXACT_OUTPUT',
        syncAmountsWithClassic: true,
        requestAmount: '1000000000000000000',
        classicAmount: '1000000000000000000',
        classicQuote: '2106000000',
        limitPrice: '0',
        inputDecimals: 6,
        outputDecimals: 18,
      })
      expect(output).toBe('1000000000000000000')
    })

    it('should throw when EXACT_OUTPUT, not sync, and limitPrice is 0', () => {
      expect(() =>
        resolveLimitOrderOutputAmountRaw({
          tradeType: 'EXACT_OUTPUT',
          syncAmountsWithClassic: false,
          requestAmount: '1000000000000000000',
          classicAmount: '1000000000000000000',
          classicQuote: '2106000000',
          limitPrice: '0',
          inputDecimals: 6,
          outputDecimals: 18,
        }),
      ).toThrow(/greater than zero/)
    })
  })

  describe('computeLimitMarketMidStrings', () => {
    it('should format ETH→USDC EXACT_INPUT mid on tokenIn/tokenOut axis', () => {
      const mids = computeLimitMarketMidStrings({
        tradeType: 'EXACT_INPUT',
        classicAmount: '1000000000000000000',
        classicQuote: '2053272578',
        tokenInDecimals: 18,
        tokenOutDecimals: 6,
      })
      expect(mids.midPriceFormatted).toBe('2053.27')
      expect(mids.midPriceFormattedInverted).toBe('0.000487027')
    })

    it('should format WBTC→ETH EXACT_OUTPUT mid with 8-decimal tokenIn raw', () => {
      const mids = computeLimitMarketMidStrings({
        tradeType: 'EXACT_OUTPUT',
        classicAmount: '1000000000000000000',
        classicQuote: '2955679',
        tokenInDecimals: 8,
        tokenOutDecimals: 18,
      })
      expect(mids.midPriceFormatted).toBe('33.8332')
      expect(mids.midPriceFormattedInverted).toBe('0.0295568')
    })

    it('should format USDC→ETH EXACT_OUTPUT mid without mis-applying SOR amount axis', () => {
      const mids = computeLimitMarketMidStrings({
        tradeType: 'EXACT_OUTPUT',
        classicAmount: '1000000000000000000',
        classicQuote: '2106000000',
        tokenInDecimals: 6,
        tokenOutDecimals: 18,
      })
      expect(mids.midPriceFormatted).toBe('0.000474834')
      expect(mids.midPriceFormattedInverted).toBe('2106')
    })
  })

  describe('buildClassicReferenceAmounts', () => {
    it('should map EXACT_OUTPUT classic amount/quote to inputRaw/outputRaw', () => {
      expect(
        buildClassicReferenceAmounts('EXACT_OUTPUT', '1000000000000000000', '2106000000'),
      ).toEqual({
        inputRaw: '2106000000',
        outputRaw: '1000000000000000000',
      })
    })

    it('should map EXACT_INPUT classic amount/quote to inputRaw/outputRaw', () => {
      expect(
        buildClassicReferenceAmounts('EXACT_INPUT', '1000000000000000000', '2106000000'),
      ).toEqual({
        inputRaw: '1000000000000000000',
        outputRaw: '2106000000',
      })
    })
  })

  describe('assertLimitMarketPriceQuoteContract', () => {
    it('should accept EXACT_OUTPUT inputRaw=quote and outputRaw=amount', () => {
      expect(() =>
        assertLimitMarketPriceQuoteContract({
          tradeType: 'EXACT_OUTPUT',
          classicAmount: '1000000000000000000',
          classicQuote: '2106000000',
          classicReferenceAmounts: {
            inputRaw: '2106000000',
            outputRaw: '1000000000000000000',
          },
        }),
      ).not.toThrow()
    })

    it('should reject EXACT_OUTPUT when classicReferenceAmounts are swapped', () => {
      expect(() =>
        assertLimitMarketPriceQuoteContract({
          tradeType: 'EXACT_OUTPUT',
          classicAmount: '1000000000000000000',
          classicQuote: '2106000000',
          classicReferenceAmounts: {
            inputRaw: '1000000000000000000',
            outputRaw: '2106000000',
          },
        }),
      ).toThrow(/inputRaw=quote, outputRaw=amount/)
    })

    it('should reject when classicReferenceAmounts is missing', () => {
      expect(() =>
        assertLimitMarketPriceQuoteContract({
          tradeType: 'EXACT_OUTPUT',
          classicAmount: '1000000000000000000',
          classicQuote: '2106000000',
        }),
      ).toThrow(/requires classicReferenceAmounts/)
    })
  })
})
