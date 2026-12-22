import { Currency } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  getUsdSpotPriceFromTokenSpotPriceToken,
  type TokenUsdSpotPriceFields,
} from 'uniswap/src/utils/tokenSpotPriceUsd'

describe('getUsdSpotPriceFromTokenSpotPriceToken', () => {
  it('should prefer token.market USD over project.markets', () => {
    const token: TokenUsdSpotPriceFields = {
      market: { price: { value: 3200 } },
      project: {
        markets: [{ currency: Currency.Usd, price: { value: 9999 } }],
      },
    }
    expect(getUsdSpotPriceFromTokenSpotPriceToken(token)).toBe(3200)
  })

  it('should select USD market by currency not array index', () => {
    const token: TokenUsdSpotPriceFields = {
      project: {
        markets: [
          { currency: Currency.Eth, price: { value: 1 } },
          { currency: Currency.Usd, price: { value: 2750.5 } },
        ],
      },
    }
    expect(getUsdSpotPriceFromTokenSpotPriceToken(token)).toBe(2750.5)
  })

  it('should return undefined when no valid USD price exists', () => {
    expect(getUsdSpotPriceFromTokenSpotPriceToken(undefined)).toBeUndefined()
    expect(
      getUsdSpotPriceFromTokenSpotPriceToken({
        project: { markets: [{ currency: Currency.Usd, price: { value: null } }] },
      }),
    ).toBeUndefined()
  })
})
