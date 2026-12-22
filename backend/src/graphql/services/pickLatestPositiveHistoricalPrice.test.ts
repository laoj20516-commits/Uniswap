/**
 * pickLatestPositiveHistoricalPrice: skip trailing price:0 stubs (BLUR local-first).
 * Run: yarn workspace backend test --testPathPattern="pickLatestPositiveHistoricalPrice"
 */

import { describe, expect, it } from '@jest/globals'
import { pickLatestPositiveHistoricalPrice } from './tokenMarketService.js'

describe('pickLatestPositiveHistoricalPrice', () => {
  it('should return null for empty or all-zero series', () => {
    expect(pickLatestPositiveHistoricalPrice(null)).toBeNull()
    expect(pickLatestPositiveHistoricalPrice([])).toBeNull()
    expect(
      pickLatestPositiveHistoricalPrice([
        { timestamp: 2, price: 0 },
        { timestamp: 1, price: 0 },
      ]),
    ).toBeNull()
  })

  it('should skip trailing zero stubs and use latest positive (BLUR hist shape)', () => {
    expect(
      pickLatestPositiveHistoricalPrice([
        { timestamp: 100, price: 0.02 },
        { timestamp: 200, price: 0.019348482186628487 },
        { timestamp: 300, price: 0 },
        { timestamp: 400, price: 0 },
      ]),
    ).toEqual({ timestamp: 200, price: 0.019348482186628487 })
  })
})
