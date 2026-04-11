import { describe, it, expect } from '@jest/globals'
import {
  getTokenVolumeForExplore,
  getTokenTVLForExplore,
  tokenPassesExploreActivityFilter,
} from './exploreStatsTokenFilter.js'
import type { LocalTokenData } from './exploreStatsService.types.js'

describe('exploreStatsTokenFilter', () => {
  it('should pass when top-level price is a positive number', () => {
    const t: LocalTokenData = { symbol: 'X', price: 1.5 }
    expect(tokenPassesExploreActivityFilter(t)).toBe(true)
    expect(getTokenVolumeForExplore(t)).toBe(0)
    expect(getTokenTVLForExplore(t)).toBe(0)
  })

  it('should pass when market.volume24H object has positive value', () => {
    const t: LocalTokenData = {
      market: { volume24H: { value: '100' } },
    }
    expect(getTokenVolumeForExplore(t)).toBe(100)
    expect(tokenPassesExploreActivityFilter(t)).toBe(true)
  })

  it('should pass when TVL only', () => {
    const t: LocalTokenData = {
      market: { totalValueLocked: { value: '50' } },
    }
    expect(getTokenTVLForExplore(t)).toBe(50)
    expect(tokenPassesExploreActivityFilter(t)).toBe(true)
  })

  it('should fail when no volume TVL or price', () => {
    const t: LocalTokenData = { symbol: 'Z', market: {} }
    expect(tokenPassesExploreActivityFilter(t)).toBe(false)
  })
})
