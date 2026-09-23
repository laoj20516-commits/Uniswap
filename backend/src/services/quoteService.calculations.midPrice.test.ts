import { describe, expect, it } from '@jest/globals'
import {
  computeMidPriceFormatted,
  computeMidPriceFormattedInverted,
} from './quoteService.calculations.js'

describe('computeMidPriceFormatted (limit UI / SwapTradeAmount)', () => {
  it('should format ETH→USDC mid price like official limit page (~2 decimals above 1000)', () => {
    const straight = computeMidPriceFormatted(
      '1000000000000000000',
      '2053272578',
      18,
      6,
    )
    expect(straight).toBe('2053.27')
  })

  it('should format inverted USDC per ETH with significant digits below 0.1', () => {
    const inverted = computeMidPriceFormattedInverted(
      '1000000000000000000',
      '2053272578',
      18,
      6,
    )
    expect(inverted).toBe('0.000487027')
  })
})
