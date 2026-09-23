import { _getStorageKey } from '@statsig/client-core'
import type { StatsigClient } from '@statsig/react-bindings'
import { LocalOverrideAdapterWrapper } from 'uniswap/src/features/gating/LocalOverrideAdapterWrapper'
import { getActiveRuntimeStatsigClient } from 'uniswap/src/features/gating/sdk/statsigActiveClientStore'
import { createStatsigNoopClient } from 'uniswap/src/features/gating/sdk/statsigNoopClient'
import { getStatsigClientUnitTestOverride } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore'
import { isUnitTestRuntime } from 'utilities/src/environment'

export type StatsigClientSingletonFactory = (apiKey: string) => StatsigClient

/**
 * Shared Statsig client / override-adapter factories for web (`statsig.ts`) and native (`statsig.native.ts`).
 * Jest uses bootstrapped clients via {@link createBootstrappedStatsigClient}; production uses SDK singletons.
 */
export function createStatsigClientFactories(input: {
  statsigApiKey: string
  createSingleton: StatsigClientSingletonFactory
}): {
  getStatsigLocalOverridesStorageKey: () => string | null
  getOverrideAdapter: () => LocalOverrideAdapterWrapper
  getStatsigClient: () => StatsigClient
} {
  const { statsigApiKey, createSingleton } = input
  let overrideAdapterInstance: LocalOverrideAdapterWrapper | undefined
  let statsigClientInstance: StatsigClient | undefined

  const getStatsigLocalOverridesStorageKey = (): string | null => {
    if (!statsigApiKey) {
      return null
    }
    return `statsig.local-overrides.${_getStorageKey(statsigApiKey)}`
  }

  const getOverrideAdapter = (): LocalOverrideAdapterWrapper => {
    if (!statsigApiKey) {
      return createStatsigNoopClient<LocalOverrideAdapterWrapper>()
    }
    if (!overrideAdapterInstance) {
      overrideAdapterInstance = new LocalOverrideAdapterWrapper(statsigApiKey)
    }
    return overrideAdapterInstance
  }

  const getStatsigClient = (): StatsigClient => {
    const activeRuntime = getActiveRuntimeStatsigClient()
    if (activeRuntime) {
      return activeRuntime
    }
    const unitTestOverride = getStatsigClientUnitTestOverride()
    if (unitTestOverride) {
      return unitTestOverride
    }
    if (!statsigApiKey) {
      return createStatsigNoopClient<StatsigClient>()
    }
    if (!statsigClientInstance) {
      statsigClientInstance = createSingleton(statsigApiKey)
    }
    return statsigClientInstance
  }

  return {
    getStatsigLocalOverridesStorageKey,
    getOverrideAdapter,
    getStatsigClient,
  }
}

/** Web Jest: empty key → noop; native tests should use the same rule via shared core. */
export function resolveRuntimeStatsigApiKey(configuredApiKey: string): string {
  return isUnitTestRuntime() ? '' : configuredApiKey
}
