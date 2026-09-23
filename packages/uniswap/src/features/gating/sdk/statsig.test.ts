import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import {
  getOverrideAdapter,
  getStatsigClient,
  getStatsigLocalOverridesStorageKey,
} from 'uniswap/src/features/gating/sdk/statsig'
import {
  primeStatsigGatesForUnitTest,
  resetStatsigUnitTestClient,
} from 'uniswap/src/features/gating/test/primeStatsigGatesForUnitTest'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

/**
 * Covers the real `uniswap/src/features/gating/sdk/statsig` module (no `jest.mock` of this module).
 *
 * Under Jest, `statsigApiKey` is empty so `StatsigClient.instance` is not used; gate checks use the same
 * bootstrapped {@link StatsigClient} path as {@link StatsigTestProvider} via {@link primeStatsigGatesForUnitTest}.
 */
describe('statsig.ts factories', () => {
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
    const gateB = 'statsig_jest_bootstrap_other_gate'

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
      expect(client.checkGate('statsig_jest_bootstrap_unknown_gate', {})).toBe(false)
    })

    it('should keep getFeatureFlag aligned with the same bootstrapped client', () => {
      expect(getFeatureFlag(FeatureFlags.UniswapX)).toBe(true)
    })

    it('should return a stable getStatsigClient reference while the unit-test override is active', () => {
      expect(getStatsigClient()).toBe(getStatsigClient())
    })
  })

  it('should drop bootstrapped evaluations after resetStatsigUnitTestClient', async () => {
    primeStatsigGatesForUnitTest({ statsig_jest_reset_probe: true })
    expect(getStatsigClient().checkGate('statsig_jest_reset_probe', {})).toBe(true)

    await resetStatsigUnitTestClient()

    expect(getStatsigClient().checkGate('statsig_jest_reset_probe', {})).toBe(false)
  })
})
