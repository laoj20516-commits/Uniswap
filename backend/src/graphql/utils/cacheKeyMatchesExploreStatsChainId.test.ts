import { describe, expect, it } from '@jest/globals'
import { CacheKeyBuilder, CacheKeys } from './CacheKeyBuilder.js'

describe('CacheKeyBuilder.cacheKeyMatchesExploreStatsChainId', () => {
  const fn = CacheKeyBuilder.cacheKeyMatchesExploreStatsChainId

  it('should match only exact chain segment per exploreStats key shape', () => {
    expect(fn('exploreStats:1', '1')).toBe(true)
    expect(fn('exploreStats:1:abc', '1')).toBe(true)
    expect(fn('exploreStats:12:x', '1')).toBe(false)
    expect(fn('exploreStats:ALL_NETWORKS', 'ALL_NETWORKS')).toBe(true)
    expect(fn('exploreStats:ALL_NETWORKS:01234567', 'ALL_NETWORKS')).toBe(true)
    expect(fn('exploreStats:1', 'ALL_NETWORKS')).toBe(false)
    expect(fn('other:1:2', '1')).toBe(false)
  })

  it('should be exposed on CacheKeys for parity with other CacheKeyBuilder helpers', () => {
    expect(CacheKeys.cacheKeyMatchesExploreStatsChainId).toBe(CacheKeyBuilder.cacheKeyMatchesExploreStatsChainId)
  })
})
