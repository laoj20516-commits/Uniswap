import {
  computeLimitMidPriceFormattedFromRaw,
  computeLimitMidPriceFormattedInvertedFromRaw,
  normalizeLimitMidPriceApiString,
} from 'utilities/src/tradingApi/limitMidPriceDisplay.js'

describe('limitMidPriceDisplay', () => {
  it('normalizeLimitMidPriceApiString should trim only', () => {
    expect(normalizeLimitMidPriceApiString('  2053.27  ')).toBe('2053.27')
    expect(normalizeLimitMidPriceApiString('')).toBeUndefined()
  })

  it('computeLimitMidPriceFormattedFromRaw should match SwapTradeAmount for ETH/USDC scale', () => {
    const straight = computeLimitMidPriceFormattedFromRaw(
      '1000000000000000000',
      '2053272578',
      18,
      6,
    )
    expect(straight).toBe('2053.27')
    const inverted = computeLimitMidPriceFormattedInvertedFromRaw(
      '1000000000000000000',
      '2053272578',
      18,
      6,
    )
    expect(inverted).toBe('0.000487027')
  })
})
