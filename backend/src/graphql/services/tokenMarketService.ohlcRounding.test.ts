declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => { toEqual: (expected: unknown) => void }

import { roundPriceForOhlcField } from './tokenMarketService.js'

describe('roundPriceForOhlcField', () => {
  it('should not collapse small positive prices to zero (TDP chart zero-candle detection)', () => {
    expect(roundPriceForOhlcField(0.000042) > 0).toEqual(true)
    expect(roundPriceForOhlcField(0.0042) > 0).toEqual(true)
  })

  it('should keep stablecoin-scale prices reasonable', () => {
    const v = roundPriceForOhlcField(1.0001)
    expect(v > 0.999 && v < 1.001).toEqual(true)
  })

  it('should return 0 only for actual zero or non-finite', () => {
    expect(roundPriceForOhlcField(0)).toEqual(0)
    expect(roundPriceForOhlcField(Number.NaN)).toEqual(0)
  })
})
