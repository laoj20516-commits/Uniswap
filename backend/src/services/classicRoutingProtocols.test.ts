import { describe, expect, it, afterEach } from '@jest/globals'
import { Protocol } from '@laotl5342/router-sdk'
import {
  classicProtocolFlagsFromConfigProtocols,
  DEFAULT_CLASSIC_PROTOCOL_TOKENS,
  PRODUCTION_ALIGNED_CLASSIC_PROTOCOL_TOKENS,
  mapClassicConfigProtocolsToSorProtocols,
} from './classicRoutingProtocols.js'

describe('classicProtocolFlagsFromConfigProtocols', () => {
  const env = process.env

  afterEach(() => {
    process.env = { ...env }
  })

  it('defaults to v2 v3 mixed without v4 when USE_LOCAL_ONLY (offline tier)', () => {
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'false'
    const f = classicProtocolFlagsFromConfigProtocols(undefined)
    expect(f.tokens).toEqual([...DEFAULT_CLASSIC_PROTOCOL_TOKENS])
    expect(f.allowsV4).toBe(false)
    expect(f.v4Only).toBe(false)
    expect(f.allowsV2V3Mixed).toBe(true)
  })

  it('defaults to v2 v3 v4 mixed when subgraph-first tier C is active', () => {
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    const f = classicProtocolFlagsFromConfigProtocols(undefined)
    expect(f.tokens).toEqual([...PRODUCTION_ALIGNED_CLASSIC_PROTOCOL_TOKENS])
    expect(f.allowsV4).toBe(true)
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

describe('mapClassicConfigProtocolsToSorProtocols', () => {
  const env = process.env

  afterEach(() => {
    process.env = { ...env }
  })

  it('maps v4-only config strings to Protocol.V4 for AlphaRouter', () => {
    expect(mapClassicConfigProtocolsToSorProtocols(['V4'])).toEqual([Protocol.V4])
  })

  it('defaults to v2 v3 mixed when config is empty and local-only', () => {
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'false'
    expect(mapClassicConfigProtocolsToSorProtocols(undefined)).toEqual([
      Protocol.V2,
      Protocol.V3,
      Protocol.MIXED,
    ])
  })

  it('defaults to v2 v3 v4 mixed when subgraph-first tier C is active', () => {
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(mapClassicConfigProtocolsToSorProtocols(undefined)).toEqual([
      Protocol.V2,
      Protocol.V3,
      Protocol.V4,
      Protocol.MIXED,
    ])
  })
})
