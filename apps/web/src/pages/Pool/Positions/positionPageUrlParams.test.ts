import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import {
  getPositionProtocolVersionFromPathname,
  parsePositionTokenIdFromUrl,
} from 'pages/Pool/Positions/positionPageUrlParams'

describe('parsePositionTokenIdFromUrl', () => {
  it('returns undefined for undefined or empty input', () => {
    expect(parsePositionTokenIdFromUrl(undefined)).toBeUndefined()
    expect(parsePositionTokenIdFromUrl('')).toBeUndefined()
  })

  it('parses decimal token id strings', () => {
    expect(parsePositionTokenIdFromUrl('0')?.toString()).toBe('0')
    expect(parsePositionTokenIdFromUrl('1')?.toString()).toBe('1')
    expect(parsePositionTokenIdFromUrl('12345')?.toString()).toBe('12345')
  })

  it('parses hex token id strings', () => {
    expect(parsePositionTokenIdFromUrl('0x0')?.toString()).toBe('0')
    expect(parsePositionTokenIdFromUrl('0x1a')?.toString()).toBe('26')
  })

  it('returns undefined for invalid numeric strings', () => {
    expect(parsePositionTokenIdFromUrl('not-a-number')).toBeUndefined()
    expect(parsePositionTokenIdFromUrl('1.5')).toBeUndefined()
    expect(parsePositionTokenIdFromUrl('0xzz')).toBeUndefined()
  })
})

describe('getPositionProtocolVersionFromPathname', () => {
  it('returns V3 when pathname includes v3', () => {
    expect(getPositionProtocolVersionFromPathname('/positions/v3/ethereum/1')).toBe(ProtocolVersion.V3)
    expect(getPositionProtocolVersionFromPathname('/foo/v3/bar')).toBe(ProtocolVersion.V3)
  })

  it('returns V4 when pathname includes v4', () => {
    expect(getPositionProtocolVersionFromPathname('/positions/v4/ethereum/1')).toBe(ProtocolVersion.V4)
  })

  it('returns UNSPECIFIED when neither v3 nor v4 appears', () => {
    expect(getPositionProtocolVersionFromPathname('/positions/ethereum/1')).toBe(ProtocolVersion.UNSPECIFIED)
    expect(getPositionProtocolVersionFromPathname('/')).toBe(ProtocolVersion.UNSPECIFIED)
  })

  it('prefers v3 segment when both substrings appear (defensive)', () => {
    expect(getPositionProtocolVersionFromPathname('/positions/v3/v4-copy/1')).toBe(ProtocolVersion.V3)
  })
})
