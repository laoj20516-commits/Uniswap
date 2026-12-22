import { quotesApplyToBuySelection } from 'pages/Swap/Buy/BuyFormContext'

describe('quotesApplyToBuySelection', () => {
  it('should return false when quotes are missing', () => {
    expect(quotesApplyToBuySelection(undefined, 'US', 'USD')).toBe(false)
    expect(quotesApplyToBuySelection({ quotes: [] } as never, 'US', 'USD')).toBe(false)
  })

  it('should accept quotes that match the selected country and fiat', () => {
    expect(
      quotesApplyToBuySelection(
        {
          quotes: [{ countryCode: 'AR', sourceCurrencyCode: 'ARS', sourceAmount: 123 }],
        } as never,
        'AR',
        'ARS',
      ),
    ).toBe(true)
  })

  it('should reject stale quotes from a previous country', () => {
    expect(
      quotesApplyToBuySelection(
        {
          quotes: [{ countryCode: 'US', sourceCurrencyCode: 'USD', sourceAmount: 100 }],
        } as never,
        'AR',
        'ARS',
      ),
    ).toBe(false)
  })
})
