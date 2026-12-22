import { describe, expect, it } from '@jest/globals'
import { areAddressesEqual } from '../test/helpers/addresses.js'
import {
  DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS,
  normalizeQuickSelectExcludedTokens,
} from './quickSelectExcludedTokens.js'

describe('quickSelectExcludedTokens (WEB-6284, backend)', () => {
  it('should default to Unichain USDT', () => {
    expect(DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS).toHaveLength(1)
    expect(DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS[0]?.chainId).toBe(130)
    expect(
      areAddressesEqual(
        DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS[0]?.address,
        '0x588ce4f028d8e7b53b687865d6a67b3a54c75518',
      ),
    ).toBe(true)
  })

  it('normalizeQuickSelectExcludedTokens should allow empty remote list', () => {
    expect(normalizeQuickSelectExcludedTokens([])).toEqual([])
  })
})
