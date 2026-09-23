import { getQuotePermitSignature } from 'uniswap/src/features/transactions/swap/utils/quotePermitSignature'

describe('getQuotePermitSignature', () => {
  it('should return hex signature when quote envelope includes permitSignature', () => {
    expect(
      getQuotePermitSignature({
        permitData: { domain: {}, types: {}, values: {} },
        permitSignature: '0xabc123',
      }),
    ).toBe('0xabc123')
  })

  it('should return undefined when permitSignature is missing or invalid', () => {
    expect(getQuotePermitSignature({ permitData: null })).toBeUndefined()
    expect(getQuotePermitSignature({ permitSignature: 'abc' })).toBeUndefined()
    expect(getQuotePermitSignature(undefined)).toBeUndefined()
  })
})
