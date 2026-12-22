import { StatsigClient, StatsigClientRN } from '@statsig/react-native-bindings'
import { config } from 'uniswap/src/config'
import {
  createStatsigClientFactories,
  resolveRuntimeStatsigApiKey,
} from 'uniswap/src/features/gating/sdk/statsigClientCore'
import { isNodeProductionEnv } from 'utilities/src/environment/nodeProcessEnv'

export {
  StatsigClient,
  StatsigOptions,
  StatsigUser,
  StorageProvider,
  TypedReturn,
} from '@statsig/react-native-bindings'

export {
  StatsigContext,
  StatsigProviderRN as StatsigProvider,
  Storage,
  useClientAsyncInitRN as useClientAsyncInit,
  useDynamicConfig,
  useExperiment,
  useFeatureGate,
  useGateValue,
  useLayer,
  useStatsigClient,
  useStatsigUser,
} from '@statsig/react-native-bindings'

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
  createSingleton: (apiKey) =>
    StatsigClientRN.instance(apiKey) as InstanceType<typeof StatsigClient>,
})

export const getStatsigLocalOverridesStorageKey = getStatsigLocalOverridesStorageKeyImpl
export const getOverrideAdapter = getOverrideAdapterImpl

/** Bootstrapped Jest client (`new StatsigClient`) vs app singleton (`StatsigClientRN.instance`). */
export const getStatsigClient = ():
  | InstanceType<typeof StatsigClient>
  | InstanceType<typeof StatsigClientRN> =>
  getStatsigClientImpl() as
    | InstanceType<typeof StatsigClient>
    | InstanceType<typeof StatsigClientRN>
