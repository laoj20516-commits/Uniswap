import { describe, expect, it } from '@jest/globals'
import { classicProtocolFlagsFromConfigProtocols, DEFAULT_CLASSIC_PROTOCOL_TOKENS } from './classicRoutingProtocols.js'

describe('classicProtocolFlagsFromConfigProtocols', () => {
  it('defaults to v2 v3 mixed without v4 (matches Routing API GET default)', () => {
    const f = classicProtocolFlagsFromConfigProtocols(undefined)
    expect(f.tokens).toEqual([...DEFAULT_CLASSIC_PROTOCOL_TOKENS])
    expect(f.allowsV4).toBe(false)
    expect(f.v4Only).toBe(false)
    expect(f.allowsV2V3Mixed).toBe(true)
  })

  it('detects v4-only (quote.full native -> erc20 on V4_SUPPORTED chains)', () => {
    const f = classicProtocolFlagsFromConfigProtocols(['V4'])
    expect(f.allowsV4).toBe(true)
    expect(f.v4Only).toBe(true)
    expect(f.allowsV2V3Mixed).toBe(false)
  })

  it('allows v4 with mixed routes when all protocols listed', () => {
    const f = classicProtocolFlagsFromConfigProtocols(['V2', 'V3', 'V4', 'MIXED'])
    expect(f.allowsV4).toBe(true)
    expect(f.v4Only).toBe(false)
    expect(f.allowsV2V3Mixed).toBe(true)
  })
})
