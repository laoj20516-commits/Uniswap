import { describe, expect, it } from '@jest/globals'

import { normalizeV4PoolIdBytes32Loose } from './v4PoolIdBytes32.js'

describe('normalizeV4PoolIdBytes32Loose', () => {
  it('should left-pad truncated 62-hex pool ids to bytes32', () => {
    expect(
      normalizeV4PoolIdBytes32Loose('0x9247ed5cc236ce94adc29731cf984baba717d1760da70487705a7bcc6a3457'),
    ).toBe('0x009247ed5cc236ce94adc29731cf984baba717d1760da70487705a7bcc6a3457')
  })

  it('should accept already-padded bytes32', () => {
    const id = '0x2480aea56b9b5d691713fc84efe6443eadd888773490ef12aed44655d96a63b1'
    expect(normalizeV4PoolIdBytes32Loose(id)).toBe(id)
  })

  it('should return null for invalid input', () => {
    expect(normalizeV4PoolIdBytes32Loose('')).toBeNull()
    expect(normalizeV4PoolIdBytes32Loose('0xzz')).toBeNull()
  })
})
