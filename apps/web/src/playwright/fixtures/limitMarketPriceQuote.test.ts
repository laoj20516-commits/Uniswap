import limitOrderEthUsdcMarketPriceQuote from 'playwright/fixtures/limitOrderEthUsdcMarketPriceQuote.json'
import {
  isRoutingApiGatewayQuotePath,
  limitPriceInputValueFromQuoteResponse,
} from 'playwright/fixtures/limitMarketPriceQuote'

describe('limitMarketPriceQuote path matching', () => {
  it('should match same-origin and absolute URA gateway /api/quote', () => {
    expect(isRoutingApiGatewayQuotePath('http://localhost:3000/api/quote')).toBe(true)
    expect(isRoutingApiGatewayQuotePath('http://localhost:3000/api/quote/')).toBe(true)
    expect(isRoutingApiGatewayQuotePath('http://127.0.0.1:4000/api/quote')).toBe(true)
    expect(isRoutingApiGatewayQuotePath('/api/quote')).toBe(true)
  })

  it('should not match Trading API quote or other /quote suffixes', () => {
    expect(isRoutingApiGatewayQuotePath('http://localhost:3000/api/trading/v1/quote')).toBe(false)
    expect(isRoutingApiGatewayQuotePath('http://localhost:3000/api/trading/v1/indicative_quote')).toBe(
      false,
    )
    expect(isRoutingApiGatewayQuotePath('http://localhost:3000/api/quickroute')).toBe(false)
    expect(isRoutingApiGatewayQuotePath('http://localhost:3000/v1/quote')).toBe(false)
  })
})

describe('limitPriceInputValueFromQuoteResponse', () => {
  it('should match LimitForm display via pickLimitOrderMarketPriceFields on production fixture', () => {
    // classicReferenceAmounts present → client recomputes SwapTradeAmount (same as LimitForm)
    expect(limitPriceInputValueFromQuoteResponse(limitOrderEthUsdcMarketPriceQuote)).toBe('2053.27')
  })

  it('should drop trailing zero when recomputing from classicReferenceAmounts (1902.60 → 1902.6)', () => {
    const body = {
      ...limitOrderEthUsdcMarketPriceQuote,
      quote: {
        ...limitOrderEthUsdcMarketPriceQuote.quote,
        limitPrice: '1902',
        classicReferenceAmounts: {
          inputRaw: '1000000000000000000',
          outputRaw: '1902600000',
        },
        midPriceFormatted: '1902.60',
        midPriceFormattedInverted: '0.0005256',
      },
    }
    expect(limitPriceInputValueFromQuoteResponse(body)).toBe('1902.6')
  })
})
