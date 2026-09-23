import { describe, expect, it } from '@jest/globals'
import { getUsdSpotPriceFromTokenSpotPriceToken } from './tokenSpotPriceUsd.js'

describe('getUsdSpotPriceFromTokenSpotPriceToken', () => {
  it('should prefer token.market USD price', () => {
    expect(
      getUsdSpotPriceFromTokenSpotPriceToken({
        market: { price: { value: 1.25 } },
        project: { markets: [{ currency: 'USD', price: { value: 9 } }] },
      }),
    ).toBe(1.25)
  })

  it('should read project.markets USD entry when market is missing', () => {
    expect(
      getUsdSpotPriceFromTokenSpotPriceToken({
        project: { markets: [{ currency: 'USD', price: { value: 0.42 } }] },
      }),
    ).toBe(0.42)
  })
})
