import {
  hasRealStatsigProviderClient,
  isNonNoopStatsigProviderClient,
} from 'uniswap/src/features/gating/statsigProviderClient'

describe('statsigProviderClient', () => {
  describe('isNonNoopStatsigProviderClient', () => {
    it('should return false for missing or noop Statsig context clients', () => {
      expect(isNonNoopStatsigProviderClient(undefined)).toBe(false)
      expect(isNonNoopStatsigProviderClient(null)).toBe(false)
      expect(
        isNonNoopStatsigProviderClient({
          isNoop: true,
          loadingStatus: 'Uninitialized',
        }),
      ).toBe(false)
    })

    it('should return true for mounted non-noop clients even when Uninitialized', () => {
      expect(
        isNonNoopStatsigProviderClient({
          loadingStatus: 'Uninitialized',
        }),
      ).toBe(true)
    })
  })

  describe('hasRealStatsigProviderClient', () => {
    it('should return false for missing or noop Statsig context clients', () => {
      expect(hasRealStatsigProviderClient(undefined)).toBe(false)
      expect(hasRealStatsigProviderClient(null)).toBe(false)
      expect(
        hasRealStatsigProviderClient({
          isNoop: true,
          loadingStatus: 'Uninitialized',
        }),
      ).toBe(false)
    })

    it('should return false when a non-noop client is Uninitialized', () => {
      expect(
        hasRealStatsigProviderClient({
          loadingStatus: 'Uninitialized',
        }),
      ).toBe(false)
    })

    it('should return true for initialized Statsig provider clients', () => {
      expect(
        hasRealStatsigProviderClient({
          loadingStatus: 'Ready',
        }),
      ).toBe(true)
      expect(
        hasRealStatsigProviderClient({
          loadingStatus: 'Loading',
        }),
      ).toBe(true)
    })
  })
})
