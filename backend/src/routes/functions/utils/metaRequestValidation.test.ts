import { describe, expect, it } from '@jest/globals'
import {
  isInvalidPoolMetaRequest,
  isInvalidTokenMetaRequest,
} from './metaRequestValidation.js'

describe('metaRequestValidation', () => {
  it('should reject invalid token meta paths aligned with cloud integration tests', () => {
    expect(isInvalidTokenMetaRequest('ethereum', '0x0')).toBe(true)
    expect(isInvalidTokenMetaRequest('ethereun', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBe(true)
    expect(isInvalidTokenMetaRequest('potato', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBe(true)
    expect(isInvalidTokenMetaRequest('ethereum', '0x123')).toBe(true)
  })

  it('should accept valid token meta paths', () => {
    expect(isInvalidTokenMetaRequest('ethereum', 'NATIVE')).toBe(false)
    expect(isInvalidTokenMetaRequest('ethereum', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBe(false)
    expect(isInvalidTokenMetaRequest('monad', 'NATIVE')).toBe(false)
    expect(isInvalidTokenMetaRequest('unichain_sepolia', 'NATIVE')).toBe(false)
  })

  it('should reject invalid pool meta paths', () => {
    expect(isInvalidPoolMetaRequest('optimism', '0x0')).toBe(true)
    expect(isInvalidPoolMetaRequest('ethereum', '0xa0b')).toBe(true)
  })

  it('should accept valid pool meta paths', () => {
    expect(
      isInvalidPoolMetaRequest('ethereum', '0xCBCdF9626bC03E24f779434178A73a0B4bad62eD'),
    ).toBe(false)
  })
})
