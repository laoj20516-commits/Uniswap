import { describe, expect, it } from '@jest/globals'
import { pruneAndRepairTokenInfoRpcMap, repairTokenInfoRpcEntry } from './tokenMetadataFromRpc.js'

describe('pruneAndRepairTokenInfoRpcMap', () => {
  it('should repair Unknown Token name from symbol and remove placeholder-only rows', () => {
    const { map, repaired, removed } = pruneAndRepairTokenInfoRpcMap({
      '1_0xabc': { decimals: 18, symbol: 'SLC', name: 'Unknown Token' },
      '1_0xdef': { decimals: 18, symbol: 'TABCDEF', name: 'Unknown Token' },
    })
    expect(map['1_0xabc']).toEqual({ decimals: 18, symbol: 'SLC', name: 'SLC' })
    expect(map['1_0xdef']).toBeUndefined()
    expect(repaired).toBe(1)
    expect(removed).toBe(1)
  })

  it('should keep compliant entries unchanged', () => {
    const entry = { decimals: 18, symbol: 'USDC', name: 'USD Coin' }
    expect(repairTokenInfoRpcEntry(entry)).toEqual(entry)
  })
})
