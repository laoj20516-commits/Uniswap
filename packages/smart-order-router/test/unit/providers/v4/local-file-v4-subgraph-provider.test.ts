import { describe, expect, it } from '@jest/globals'
import { ADDRESS_ZERO } from '@uniswap/router-sdk'

import { normalizeRawV4SubgraphPool } from '../../../../src/providers/v4/local-file-v4-subgraph-provider'

describe('normalizeRawV4SubgraphPool', () => {
  it('maps IPFS-style pool row to V4SubgraphPool', () => {
    const row = {
      id: '0xabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabca',
      feeTier: '500',
      tickSpacing: '10',
      hooks: '0x1111111111111111111111111111111111111111',
      liquidity: '99',
      token0: {
        id: '0x2222222222222222222222222222222222222222',
        symbol: 'A',
        name: 'TokenA',
        decimals: '18',
      },
      token1: {
        id: '0x3333333333333333333333333333333333333333',
        symbol: 'B',
        name: 'TokenB',
        decimals: '6',
      },
      tvlETH: 2,
      tvlUSD: 5000,
    }
    const out = normalizeRawV4SubgraphPool(row)
    expect(out).toEqual({
      id: '0xabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabcabca',
      feeTier: '500',
      tickSpacing: '10',
      hooks: '0x1111111111111111111111111111111111111111',
      liquidity: '99',
      token0: {
        id: '0x2222222222222222222222222222222222222222',
        symbol: 'A',
        name: 'TokenA',
        decimals: '18',
      },
      token1: {
        id: '0x3333333333333333333333333333333333333333',
        symbol: 'B',
        name: 'TokenB',
        decimals: '6',
      },
      tvlETH: 2,
      tvlUSD: 5000,
    })
  })

  it('derives tickSpacing and ADDRESS_ZERO hooks from localPools-style rows', () => {
    const row = {
      poolId: '0xe500210c7ea6bfd9f69dce044b09ef384ec2b34832f132baec3b418208e3a6',
      feeTier: 500,
      hook: null,
      token0: { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6, symbol: 'USDC' },
      token1: { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', decimals: 18, symbol: 'WETH' },
      totalValueLockedUSD: { value: 1000 },
    }
    const out = normalizeRawV4SubgraphPool(row)
    expect(out?.id).toBe('0x00e500210c7ea6bfd9f69dce044b09ef384ec2b34832f132baec3b418208e3a6')
    expect(out?.tickSpacing).toBe('10')
    expect(out?.hooks).toBe(ADDRESS_ZERO)
    expect(out?.liquidity).toBe('0')
    expect(out?.token0.id).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('left-pads truncated localPools poolId to bytes32', () => {
    const row = {
      id: '0x9247ed5cc236ce94adc29731cf984baba717d1760da70487705a7bcc6a3457',
      feeTier: '3000',
      token0: { id: '0x1111111111111111111111111111111111111111', decimals: '18' },
      token1: { id: '0x2222222222222222222222222222222222222222', decimals: '18' },
    }
    const out = normalizeRawV4SubgraphPool(row)
    expect(out?.id).toBe('0x009247ed5cc236ce94adc29731cf984baba717d1760da70487705a7bcc6a3457')
    expect(out?.id).toHaveLength(66)
  })

  it('returns null for invalid rows', () => {
    expect(normalizeRawV4SubgraphPool(null)).toBeNull()
    expect(normalizeRawV4SubgraphPool({})).toBeNull()
  })
})
