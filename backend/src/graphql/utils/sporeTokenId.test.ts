import { describe, expect, it } from '@jest/globals'
import { decodeSporeTokenGlobalId, isSporeTokenGlobalId } from './sporeTokenId.js'

describe('sporeTokenId', () => {
  it('should decode base64 Token:ETHEREUM_null as native placeholder', () => {
    const decoded = decodeSporeTokenGlobalId('VG9rZW46RVRIRVJFVU1fbnVsbA==')
    expect(decoded).toEqual({ chainName: 'ETHEREUM', address: null })
    expect(isSporeTokenGlobalId('VG9rZW46RVRIRVJFVU1fbnVsbA==')).toBe(true)
  })

  it('should decode base64 Token:SONEIUM_null', () => {
    expect(decodeSporeTokenGlobalId('VG9rZW46U09ORUlVTV9udWxs')).toEqual({
      chainName: 'SONEIUM',
      address: null,
    })
  })

  it('should decode plain Token:ETHEREUM:0x address segment', () => {
    const addr = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
    expect(decodeSporeTokenGlobalId(`Token:ETHEREUM:${addr}`)).toEqual({
      chainName: 'ETHEREUM',
      address: addr,
    })
  })

  it('should return null for EVM addresses', () => {
    expect(decodeSporeTokenGlobalId('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')).toBeNull()
  })
})
