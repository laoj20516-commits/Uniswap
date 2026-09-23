import { Log } from '@statsig/client-core'
import { renderHook } from '@testing-library/react-native'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag, useStatsigClientStatus } from 'uniswap/src/features/gating/hooks'

describe('gating hooks without StatsigProvider', () => {
  it('should not emit Statsig Log.warn when reading feature flags outside provider', () => {
    const warnSpy = jest.spyOn(Log, 'warn').mockImplementation(() => {})

    try {
      const { result: flagResult } = renderHook(() => useFeatureFlag(FeatureFlags.Datadog))
      const { result: statusResult } = renderHook(() => useStatsigClientStatus())

      expect(flagResult.current).toBe(false)
      expect(statusResult.current).toEqual({
        isStatsigLoading: true,
        isStatsigReady: false,
        isStatsigUninitialized: true,
      })
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })
})
