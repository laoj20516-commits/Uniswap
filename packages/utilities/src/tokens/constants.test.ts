import { describe, expect, it } from '@jest/globals'
import {
  BACKEND_NATIVE_TOKEN_ADDRESS_SENTINEL,
  DEFAULT_NATIVE_CURRENCY_ADDRESS,
  isNativeTokenAddressInput,
  NATIVE_TOKEN_REQUEST_PLACEHOLDER,
  ZERO_ADDRESS_NATIVE_SENTINEL,
} from 'utilities/src/tokens/constants'

describe('tokens/constants native conventions', () => {
  it('should expose canonical EVM native address', () => {
    expect(DEFAULT_NATIVE_CURRENCY_ADDRESS).toMatch(/^0x[a-f0-9]{40}$/)
  })

  it('should treat empty string and NATIVE as native token inputs', () => {
    expect(isNativeTokenAddressInput('')).toBe(true)
    expect(isNativeTokenAddressInput('   ')).toBe(true)
    expect(isNativeTokenAddressInput(NATIVE_TOKEN_REQUEST_PLACEHOLDER)).toBe(true)
    expect(isNativeTokenAddressInput('  NATIVE  ')).toBe(true)
    expect(isNativeTokenAddressInput('native')).toBe(true)
  })

  it('should treat zero-address native sentinel as native input (case-insensitive)', () => {
    expect(isNativeTokenAddressInput(ZERO_ADDRESS_NATIVE_SENTINEL)).toBe(true)
    expect(isNativeTokenAddressInput('0x0000000000000000000000000000000000000000')).toBe(true)
    expect(
      isNativeTokenAddressInput('0x0000000000000000000000000000000000000000'.toUpperCase()),
    ).toBe(true)
  })

  it('should not treat 0xeeee or arbitrary non-zero ERC-20 addresses as zero-address native sentinel', () => {
    expect(isNativeTokenAddressInput(DEFAULT_NATIVE_CURRENCY_ADDRESS)).toBe(false)
    expect(isNativeTokenAddressInput('0x0000000000000000000000000000000000000001')).toBe(false)
  })

  it('should document backend sentinel is empty string', () => {
    expect(BACKEND_NATIVE_TOKEN_ADDRESS_SENTINEL).toBe('')
  })
})
