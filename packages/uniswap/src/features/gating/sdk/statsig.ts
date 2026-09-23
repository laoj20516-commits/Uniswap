import { StatsigClient } from '@statsig/react-bindings'
import { config } from 'uniswap/src/config'
import {
  createStatsigClientFactories,
  resolveRuntimeStatsigApiKey,
} from 'uniswap/src/features/gating/sdk/statsigClientCore'
import { isNodeProductionEnv } from 'utilities/src/environment/nodeProcessEnv'

// Re‑export core bindings so downstream imports stay unchanged
export { StatsigClient } from '@statsig/react-bindings'

export type {
  StatsigOptions,
  StatsigUser,
  StorageProvider,
  TypedReturn,
} from '@statsig/react-bindings'

export {
  StatsigContext,
  StatsigProvider,
  Storage,
  useClientAsyncInit,
  useDynamicConfig,
  useExperiment,
  useFeatureGate,
  useGateValue,
  useLayer,
  useStatsigClient,
  useStatsigUser,
} from '@statsig/react-bindings'

export { setStatsigClientForUnitTests } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore'

const statsigApiKey = resolveRuntimeStatsigApiKey(config.statsigApiKey)

if (!statsigApiKey && isNodeProductionEnv()) {
  throw new Error('STATSIG_API_KEY is not set (production build)')
}

const {
  getStatsigLocalOverridesStorageKey: getStatsigLocalOverridesStorageKeyImpl,
  getOverrideAdapter: getOverrideAdapterImpl,
  getStatsigClient: getStatsigClientImpl,
} = createStatsigClientFactories({
  statsigApiKey,
  createSingleton: (apiKey) => StatsigClient.instance(apiKey),
})

export const getStatsigLocalOverridesStorageKey = getStatsigLocalOverridesStorageKeyImpl
export const getOverrideAdapter = getOverrideAdapterImpl
export const getStatsigClient = getStatsigClientImpl
