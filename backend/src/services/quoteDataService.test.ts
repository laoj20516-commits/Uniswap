import { describe, expect, it } from '@jest/globals'
import { resolveQuoteTokenRef } from './quoteDataService.js'

describe('resolveQuoteTokenRef', () => {
  it('should resolve USDC symbol on Ethereum mainnet to contract address', async () => {
    const r = await resolveQuoteTokenRef(1, 'USDC')
    expect(r.type).toBe('erc20')
    if (r.type === 'erc20') {
      expect(r.address.toLowerCase()).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    }
  })

  it('should return native for ETH placeholder on mainnet', async () => {
    const r = await resolveQuoteTokenRef(1, 'ETH')
    expect(r.type).toBe('native')
  })

  it('should return not_found for nonsense symbol', async () => {
    const r = await resolveQuoteTokenRef(1, 'NOT_A_REAL_SYMBOL_XYZ')
    expect(r.type).toBe('not_found')
  })
})
