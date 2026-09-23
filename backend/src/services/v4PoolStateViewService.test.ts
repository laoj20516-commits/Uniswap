import { describe, expect, it } from '@jest/globals'
import {
  getStateViewFeeDiscoveryTimeoutMs,
  normalizeV4PoolIdBytes32,
  STATE_VIEW_RPC_TIMEOUT_MS,
} from './v4PoolStateViewService.js'
import { getQuoteSubgraphQueryTimeoutMs } from './config/quoteSubgraphConfig.js'

describe('v4PoolStateViewService', () => {
  it('should align fee-discovery timeout with quote subgraph fail-fast and stay below full StateView budget', () => {
    expect(getStateViewFeeDiscoveryTimeoutMs()).toBe(getQuoteSubgraphQueryTimeoutMs())
    expect(getStateViewFeeDiscoveryTimeoutMs()).toBeLessThan(STATE_VIEW_RPC_TIMEOUT_MS)
    expect(getStateViewFeeDiscoveryTimeoutMs()).toBeGreaterThan(0)
  })

  describe('normalizeV4PoolIdBytes32', () => {
    it('should accept lowercase 0x + 64 hex pool id', () => {
      const poolId = '0x' + 'a'.repeat(64)
      expect(normalizeV4PoolIdBytes32(poolId)).toBe(poolId)
    })

    it('should normalize uppercase to lowercase', () => {
      const poolId = '0x' + 'A'.repeat(64)
      expect(normalizeV4PoolIdBytes32(poolId)).toBe('0x' + 'a'.repeat(64))
    })

    it('should return null for V3-style 42-char address', () => {
      expect(normalizeV4PoolIdBytes32('0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640')).toBeNull()
    })

    it('should return null for empty or malformed ids', () => {
      expect(normalizeV4PoolIdBytes32('')).toBeNull()
      expect(normalizeV4PoolIdBytes32('not-a-pool-id')).toBeNull()
      expect(normalizeV4PoolIdBytes32('0xabc')).toBeNull()
    })
  })
})
