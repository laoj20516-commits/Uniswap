import { decodeBytes32String } from './tokenMetadataRpc.js'

describe('decodeBytes32String', () => {
  it('decodes MKR-style bytes32 hex symbol', () => {
    const hex = '0x4d4b5200000000000000000000000000000000000000000000000000000000'
    expect(decodeBytes32String(hex)).toBe('MKR')
  })

  it('strips embedded null bytes from utf8 strings', () => {
    expect(decodeBytes32String('ABC\0\0')).toBe('ABC')
  })

  it('returns empty string for null input', () => {
    expect(decodeBytes32String(null)).toBe('')
  })
})
