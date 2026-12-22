import { buildStatsigBootstrapJson, JEST_STATSIG_SDK_KEY } from 'uniswap/src/features/gating/statsigBootstrapJson'
import {
  getBootstrapStatsigClientConstructor,
  type StatsigUser,
} from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'

export type CreateJestBootstrappedStatsigClientOptions = {
  enableStatsigEventLogging?: boolean
}

/**
 * Synchronous in-memory Statsig client for Jest (shared by {@link ../StatsigTestProvider} and optional
 * non-React callers). No network; pairs with {@link buildStatsigBootstrapJson}.
 */
export function createJestBootstrappedStatsigClient(
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  options: CreateJestBootstrappedStatsigClientOptions = {},
): InstanceType<ReturnType<typeof getBootstrapStatsigClientConstructor>> {
  const { enableStatsigEventLogging = false } = options
  const StatsigCtor = getBootstrapStatsigClientConstructor()
  const c = new StatsigCtor(JEST_STATSIG_SDK_KEY, user, {
    disableLogging: !enableStatsigEventLogging,
    networkConfig: enableStatsigEventLogging
      ? {}
      : {
          preventAllNetworkTraffic: true,
        },
    environment: { tier: 'development' },
  })
  c.dataAdapter.setData(buildStatsigBootstrapJson(user, gateValues))
  c.initializeSync()
  return c
}
