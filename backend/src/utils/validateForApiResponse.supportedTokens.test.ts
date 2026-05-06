import { describe, expect, it } from '@jest/globals'
import { validateForResponse } from './validateForApiResponse.js'

describe('validateForResponse SupportedTokens', () => {
  it('should drop duplicate chainId + address + cryptoCurrencyCode rows', () => {
    const body = {
      supportedTokens: [
        {
          cryptoCurrencyCode: 'ETH',
          displayName: 'Ether',
          address: '0x0000000000000000000000000000000000000000',
          cryptoCurrencyChain: 'ethereum',
          chainId: '1',
          symbol: 'ETH',
        },
        {
          cryptoCurrencyCode: 'ETH',
          displayName: 'Ether',
          address: '0x0000000000000000000000000000000000000000',
          cryptoCurrencyChain: 'ethereum',
          chainId: '1',
          symbol: 'ETH',
        },
        {
          cryptoCurrencyCode: 'ETH',
          displayName: 'Ether',
          address: '0x0000000000000000000000000000000000000000',
          cryptoCurrencyChain: 'optimism',
          chainId: '10',
          symbol: 'ETH',
        },
      ],
    }
    const r = validateForResponse(body, 'SupportedTokens')
    expect(r.success).toBe(true)
    if (!r.success) {
      return
    }
    expect((r.data as { supportedTokens: unknown[] }).supportedTokens).toHaveLength(2)
  })
})
