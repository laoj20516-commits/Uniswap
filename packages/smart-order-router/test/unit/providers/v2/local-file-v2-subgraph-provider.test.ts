import { describe, expect, it } from '@jest/globals'

import { normalizeRawV2SubgraphPool } from '../../../../src/providers/v2/local-file-v2-subgraph-provider'

describe('normalizeRawV2SubgraphPool', () => {
  it('maps IPFS-style pool row to V2SubgraphPool', () => {
    const row = {
      id: '0xAbC000000000000000000000000000000000000',
      reserveETH: 1.5,
      token0: { id: '0x1111111111111111111111111111111111111111', symbol: 'A' },
      token1: { id: '0x2222222222222222222222222222222222222222', symbol: 'B' },
      totalSupply: 0.001,
      trackedReserveETH: 1.5,
    }
    const out = normalizeRawV2SubgraphPool(row)
    expect(out).toEqual({
      id: '0xabc000000000000000000000000000000000000',
      token0: { id: '0x1111111111111111111111111111111111111111' },
      token1: { id: '0x2222222222222222222222222222222222222222' },
      supply: 0.001,
      reserve: 1.5,
      reserveUSD: 1.5 * 2500,
    })
  })

  it('uses reserveUSD when present', () => {
    const row = {
      id: '0xabc',
      reserveETH: 1,
      reserveUSD: 999,
      token0: { id: '0x10', symbol: 'A' },
      token1: { id: '0x20', symbol: 'B' },
      totalSupply: 1,
      trackedReserveETH: 1,
    }
    const out = normalizeRawV2SubgraphPool(row)
    expect(out?.reserveUSD).toBe(999)
  })

  it('returns null for invalid rows', () => {
    expect(normalizeRawV2SubgraphPool(null)).toBeNull()
    expect(normalizeRawV2SubgraphPool({})).toBeNull()
    expect(normalizeRawV2SubgraphPool({ id: '0x1', token0: {}, token1: { id: '0x2' } })).toBeNull()
  })
})
