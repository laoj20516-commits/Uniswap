import { buildBootstrappedStatsigInstanceKey } from 'uniswap/src/features/gating/sdk/buildBootstrappedStatsigInstanceKey'
import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'
import { JEST_STATSIG_SDK_KEY } from 'uniswap/src/features/gating/statsigBootstrapJson'

/**
 * Derives a stable Statsig SDK key for Jest bootstrap clients.
 *
 * @see buildBootstrappedStatsigInstanceKey
 */
export function buildJestStatsigInstanceKey(
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  enableStatsigEventLogging: boolean,
): string {
  return buildBootstrappedStatsigInstanceKey(
    JEST_STATSIG_SDK_KEY,
    user,
    gateValues,
    enableStatsigEventLogging,
  )
}
