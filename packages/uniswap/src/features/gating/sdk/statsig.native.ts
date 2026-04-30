import { _getStorageKey } from '@statsig/client-core'
import { StatsigClient, StatsigClientRN } from '@statsig/react-native-bindings'
import { config } from 'uniswap/src/config'
import { LocalOverrideAdapterWrapper } from 'uniswap/src/features/gating/LocalOverrideAdapterWrapper'
import { getStatsigClientUnitTestOverride } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore'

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

let localOverrideAdapter: LocalOverrideAdapterWrapper

export function getStatsigLocalOverridesStorageKey(): string | null {
  if (!config.statsigApiKey) {
    return null
  }
  return `statsig.local-overrides.${_getStorageKey(config.statsigApiKey)}`
}

export const getOverrideAdapter = (): LocalOverrideAdapterWrapper => {
  if (!localOverrideAdapter) {
    localOverrideAdapter = new LocalOverrideAdapterWrapper(config.statsigApiKey)
  }
  return localOverrideAdapter
}

/** Bootstrapped Jest client (`new StatsigClient`) vs app singleton (`StatsigClientRN.instance`). */
type StatsigClientInstance =
  | InstanceType<typeof StatsigClient>
  | InstanceType<typeof StatsigClientRN>

export const getStatsigClient = (): StatsigClientInstance => {
  const unitTestOverride = getStatsigClientUnitTestOverride()
  if (unitTestOverride) {
    return unitTestOverride as StatsigClientInstance
  }
  return StatsigClientRN.instance(config.statsigApiKey) as StatsigClientInstance
}
