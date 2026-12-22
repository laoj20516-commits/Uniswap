import { describe, expect, it } from '@jest/globals'

import { normalizeRawV3SubgraphPool } from '../../../../src/providers/v3/local-file-v3-subgraph-provider'

describe('normalizeRawV3SubgraphPool', () => {
  it('maps IPFS-style pool row to V3SubgraphPool', () => {
    const row = {
      id: '0xAbC0000000000000000000000000000000000001',
      feeTier: '500',
      liquidity: '12345',
      token0: { id: '0x1111111111111111111111111111111111111111' },
      token1: { id: '0x2222222222222222222222222222222222222222' },
      tvlETH: 1.5,
      tvlUSD: 3000,
    }
    const out = normalizeRawV3SubgraphPool(row)
    expect(out).toEqual({
      id: '0xabc0000000000000000000000000000000000001',
      feeTier: '500',
      liquidity: '12345',
      token0: { id: '0x1111111111111111111111111111111111111111' },
      token1: { id: '0x2222222222222222222222222222222222222222' },
      tvlETH: 1.5,
      tvlUSD: 3000,
    })
  })

  it('maps localPools Amount wrapper and chainId:address token ids', () => {
    const row = {
      address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
      feeTier: 500,
      liquidity: '5544621101386489381',
      token0: {
        id: '1:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      },
      token1: {
        id: '1:0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
        address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      },
      totalValueLockedUSD: { value: 344373646.16 },
    }
    const out = normalizeRawV3SubgraphPool(row)
    expect(out?.id).toBe('0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640')
    expect(out?.feeTier).toBe('500')
    expect(out?.token0.id).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    expect(out?.tvlUSD).toBeCloseTo(344373646.16)
    expect(out?.tvlETH).toBeGreaterThan(0)
  })

  it('returns null for invalid rows', () => {
    expect(normalizeRawV3SubgraphPool(null)).toBeNull()
    expect(normalizeRawV3SubgraphPool({})).toBeNull()
    expect(normalizeRawV3SubgraphPool({ id: '0x1', token0: {}, token1: { id: '0x2' } })).toBeNull()
  })
})
