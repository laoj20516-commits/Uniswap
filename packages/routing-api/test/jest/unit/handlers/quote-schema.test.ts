import { describe, expect, it } from '@jest/globals'
import { QuoteQueryParamsJoi } from '../../../../lib/handlers/quote/schema/quote-schema'

const MAX_UINT256 = ((1n << 256n) - 1n).toString()
const UINT256_OVERFLOW = (1n << 256n).toString()

function validParams(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    tokenInAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    tokenInChainId: 1,
    tokenOutAddress: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    tokenOutChainId: 1,
    amount: '1',
    type: 'exactIn',
    ...overrides,
  }
}

describe('QuoteQueryParamsJoi amount uint256 bounds', () => {
  it('accepts max uint256 amount', () => {
    const { error } = QuoteQueryParamsJoi.validate(validParams({ amount: MAX_UINT256 }))
    expect(error).toBeUndefined()
  })

  it('rejects amount above uint256 max', () => {
    const { error } = QuoteQueryParamsJoi.validate(validParams({ amount: UINT256_OVERFLOW }))
    expect(error).toBeDefined()
  })

  it('rejects non-numeric amount values', () => {
    const { error } = QuoteQueryParamsJoi.validate(validParams({ amount: '1e18' }))
    expect(error).toBeDefined()
  })
})
