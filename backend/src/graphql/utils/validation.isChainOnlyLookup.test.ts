import { describe, expect, it } from '@jest/globals'
import {
  DEFAULT_NATIVE_ADDRESS,
  isNativePlaceholder,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../../constants/chainAddresses.js'
import { isChainOnlyForLookup } from './validation.js'

describe('isNativePlaceholder (via chainAddresses re-export path)', () => {
  it('should treat DEFAULT_NATIVE_ADDRESS as native placeholder', () => {
    expect(isNativePlaceholder(DEFAULT_NATIVE_ADDRESS)).toBe(true)
    expect(isNativePlaceholder(DEFAULT_NATIVE_ADDRESS.toUpperCase())).toBe(true)
  })

  it('should treat trading API zero address as native placeholder', () => {
    expect(isNativePlaceholder(NATIVE_ADDRESS_FOR_TRADING_API)).toBe(true)
  })
})

describe('isChainOnlyForLookup', () => {
  it('should be true for empty and DEFAULT_NATIVE_ADDRESS', () => {
    expect(isChainOnlyForLookup(null)).toBe(true)
    expect(isChainOnlyForLookup('')).toBe(true)
    expect(isChainOnlyForLookup('  ')).toBe(true)
    expect(isChainOnlyForLookup(DEFAULT_NATIVE_ADDRESS)).toBe(true)
    expect(isChainOnlyForLookup(NATIVE_ADDRESS_FOR_TRADING_API)).toBe(true)
    expect(isChainOnlyForLookup('NATIVE')).toBe(true)
  })

  it('should be false for normal ERC20 address', () => {
    expect(isChainOnlyForLookup('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')).toBe(false)
  })
})
