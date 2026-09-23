import { describe, expect, it } from '@jest/globals'
import {
  AutoSlippage,
  MAX_AUTO_SLIPPAGE_TOLERANCE,
  applyProductionDefaultQuoteSlippage,
  resolveEffectiveClassicSlippagePercent,
  resolveTradingApiQuoteSlippage,
} from '@uniswap/trading-api-route-types'

describe('resolveTradingApiQuoteSlippage', () => {
  it('should map explicit slippageTolerance to quoteService and AlphaRouter fields', () => {
    expect(resolveTradingApiQuoteSlippage({ slippageTolerance: 20 })).toEqual({
      slippageTolerance: 20,
      classicSlippageTolerance: '20',
    })
  })

  it('should map autoSlippage DEFAULT to production MAX_AUTO_SLIPPAGE_TOLERANCE', () => {
    expect(resolveTradingApiQuoteSlippage({ autoSlippage: AutoSlippage.DEFAULT })).toEqual({
      slippageTolerance: MAX_AUTO_SLIPPAGE_TOLERANCE,
      classicSlippageTolerance: String(MAX_AUTO_SLIPPAGE_TOLERANCE),
    })
  })

  it('should prefer explicit slippageTolerance over autoSlippage', () => {
    expect(
      resolveTradingApiQuoteSlippage({
        slippageTolerance: 12.5,
        autoSlippage: AutoSlippage.DEFAULT,
      }),
    ).toEqual({
      slippageTolerance: 12.5,
      classicSlippageTolerance: '12.5',
    })
  })

  it('should return empty when neither slippage field is set', () => {
    expect(resolveTradingApiQuoteSlippage({})).toEqual({})
  })
})

describe('resolveEffectiveClassicSlippagePercent', () => {
  it('should default swap quotes to MAX_AUTO_SLIPPAGE_TOLERANCE when unset', () => {
    expect(resolveEffectiveClassicSlippagePercent({})).toBe(MAX_AUTO_SLIPPAGE_TOLERANCE)
  })

  it('should leave USD spot quotes without slippage undefined', () => {
    expect(resolveEffectiveClassicSlippagePercent({}, { isUsdSpotQuote: true })).toBeUndefined()
  })
})

describe('applyProductionDefaultQuoteSlippage', () => {
  it('should fill auto default for swap quotes', () => {
    expect(applyProductionDefaultQuoteSlippage({})).toEqual({
      slippageTolerance: MAX_AUTO_SLIPPAGE_TOLERANCE,
      classicSlippageTolerance: String(MAX_AUTO_SLIPPAGE_TOLERANCE),
    })
  })

  it('should not change USD spot quotes without slippage', () => {
    expect(applyProductionDefaultQuoteSlippage({}, { isUsdSpotQuote: true })).toEqual({})
  })
})
