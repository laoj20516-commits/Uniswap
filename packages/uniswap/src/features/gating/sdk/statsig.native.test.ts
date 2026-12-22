import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import {
  getOverrideAdapter,
  getStatsigClient,
  getStatsigLocalOverridesStorageKey,
} from 'uniswap/src/features/gating/sdk/statsig.native'
import {
  primeStatsigGatesForUnitTest,
  resetStatsigUnitTestClient,
} from 'uniswap/src/features/gating/test/primeStatsigGatesForUnitTest'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

/**
 * Covers `uniswap/src/features/gating/sdk/statsig.native` explicitly (not the conditional `sdk/statsig` barrel).
 * Uses the same bootstrapped {@link StatsigClient} path as {@link primeStatsigGatesForUnitTest} — no
 * `jest.mock` of this module or Statsig SDK.
 */
describe('statsig.native.ts factories', () => {
  afterEach(async () => {
    await resetStatsigUnitTestClient()
  })

  it('should treat unit-test runtime as empty SDK key so local overrides storage key is null', () => {
    expect(isUnitTestRuntime()).toBe(true)
    expect(getStatsigLocalOverridesStorageKey()).toBeNull()
  })

  it('should construct override adapter without throwing when SDK key is absent', () => {
    expect(() => getOverrideAdapter()).not.toThrow()
  })

  describe('with primeStatsigGatesForUnitTest (bootstrapped StatsigClient)', () => {
    const gateA = getFeatureFlagName(FeatureFlags.UniswapX)
    const gateB = 'statsig_native_jest_bootstrap_other_gate'

    beforeEach(() => {
      primeStatsigGatesForUnitTest({
        [gateA]: true,
        [gateB]: false,
      })
    })

    it('should resolve getStatsigClient to bootstrapped client and evaluate checkGate from bootstrap JSON', () => {
      const client = getStatsigClient()
      expect(client.checkGate(gateA, {})).toBe(true)
      expect(client.checkGate(gateB, {})).toBe(false)
      expect(client.checkGate('statsig_native_jest_bootstrap_unknown_gate', {})).toBe(false)
    })

    it('should keep getFeatureFlag aligned with shared unit-test Statsig override', () => {
      expect(getFeatureFlag(FeatureFlags.UniswapX)).toBe(true)
    })

    it('should return a stable getStatsigClient reference while the unit-test override is active', () => {
      expect(getStatsigClient()).toBe(getStatsigClient())
    })
  })

  it('should drop bootstrapped evaluations after resetStatsigUnitTestClient', async () => {
    primeStatsigGatesForUnitTest({ statsig_native_jest_reset_probe: true })
    expect(getStatsigClient().checkGate('statsig_native_jest_reset_probe', {})).toBe(true)

    await resetStatsigUnitTestClient()

    expect(getStatsigClient().checkGate('statsig_native_jest_reset_probe', {})).toBe(false)
  })
})
