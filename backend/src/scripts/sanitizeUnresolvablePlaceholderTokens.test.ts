import { describe, expect, it } from '@jest/globals'
import {
  isPlaceholderTokenRow,
  isUnresolvablePlaceholderToken,
} from './sanitizeUnresolvablePlaceholderTokens.js'

describe('sanitizeUnresolvablePlaceholderTokens', () => {
  it('should detect placeholder rows by symbol or name', () => {
    expect(isPlaceholderTokenRow('T27B325', 'USD Coin')).toBe(true)
    expect(isPlaceholderTokenRow('USDC', 'Unknown Token')).toBe(true)
    expect(isPlaceholderTokenRow('USDC', 'USD Coin')).toBe(false)
  })

  it('should not flag non-evm placeholder rows as unresolvable', () => {
    expect(
      isUnresolvablePlaceholderToken({
        chainId: 101,
        address: 'So11111111111111111111111111111111111111112',
        symbol: 'TOKEN',
        name: 'Unknown Token',
      }),
    ).toBe(false)
  })
})
