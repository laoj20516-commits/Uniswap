import { describe, expect, it } from '@jest/globals'
import {
  extractStatsigEnvironmentTier,
  isKnownStatsigEnvironmentTier,
  resolveKnownStatsigTier,
  STATSIG_ENVIRONMENT_TIER_VALUES,
} from './statsigTier.js'

describe('statsigTier', () => {
  it('should extract tier from Statsig initialize-style body', () => {
    expect(
      extractStatsigEnvironmentTier({
        user: { statsigEnvironment: { tier: 'development' } },
        hash: 'djb2',
      }),
    ).toBe('development')
  })

  it('should return undefined when tier missing', () => {
    expect(extractStatsigEnvironmentTier({ user: {} })).toBeUndefined()
    expect(extractStatsigEnvironmentTier(null)).toBeUndefined()
  })

  it('should recognize known tiers case-insensitively', () => {
    expect(isKnownStatsigEnvironmentTier('Staging')).toBe(true)
    expect(isKnownStatsigEnvironmentTier('unknown')).toBe(false)
  })

  it('should resolve canonical tier for rule lookup', () => {
    expect(resolveKnownStatsigTier('Production')).toBe('production')
    expect(resolveKnownStatsigTier('nope')).toBeUndefined()
  })

  it('should list tiers aligned with interface StatsigEnvName', () => {
    expect(STATSIG_ENVIRONMENT_TIER_VALUES).toEqual(
      expect.arrayContaining(['development', 'production', 'staging', 'beta']),
    )
    expect(STATSIG_ENVIRONMENT_TIER_VALUES).toHaveLength(4)
  })
})
