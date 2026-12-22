import { describe, expect, it } from '@jest/globals'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { normalizePoolsProtocolVersion, normalizePoolsProtocolVersions } from './poolsProtocolVersion.js'

describe('normalizePoolsProtocolVersion', () => {
  it('should map Connect JSON enum names to numeric ProtocolVersion', () => {
    expect(normalizePoolsProtocolVersion('PROTOCOL_VERSION_V2')).toBe(ProtocolVersion.V2)
    expect(normalizePoolsProtocolVersion('PROTOCOL_VERSION_V3')).toBe(ProtocolVersion.V3)
    expect(normalizePoolsProtocolVersion('PROTOCOL_VERSION_V4')).toBe(ProtocolVersion.V4)
  })

  it('should map short labels and digit strings', () => {
    expect(normalizePoolsProtocolVersion('V4')).toBe(ProtocolVersion.V4)
    expect(normalizePoolsProtocolVersion('3')).toBe(ProtocolVersion.V4)
    expect(normalizePoolsProtocolVersion(3)).toBe(ProtocolVersion.V4)
  })

  it('should return undefined for unrecognized values', () => {
    expect(normalizePoolsProtocolVersion('nope')).toBeUndefined()
    expect(normalizePoolsProtocolVersion(99)).toBeUndefined()
  })
})

describe('normalizePoolsProtocolVersions', () => {
  it('should coerce mixed Connect JSON arrays used by ListPools', () => {
    expect(normalizePoolsProtocolVersions(['PROTOCOL_VERSION_V4'])).toEqual([ProtocolVersion.V4])
    expect(normalizePoolsProtocolVersions([ProtocolVersion.V4, 'V3'])).toEqual([
      ProtocolVersion.V4,
      ProtocolVersion.V3,
    ])
  })

  it('should return empty array for empty/missing input (means all versions at call sites)', () => {
    expect(normalizePoolsProtocolVersions([])).toEqual([])
    expect(normalizePoolsProtocolVersions(undefined)).toEqual([])
  })
})
