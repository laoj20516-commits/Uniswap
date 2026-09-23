import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'

/**
 * Stable Statsig SDK instance key for bootstrapped (local / Jest) clients.
 *
 * Production uses one real `client-*` key → `StatsigClient.instance`. Bootstrapped mode uses a
 * prefix (`LOCAL_STATSIG_CLIENT_SDK_KEY` or {@link JEST_STATSIG_SDK_KEY}) plus serialized user/gates
 * so nested providers and primed clients never register two live clients under the same key.
 */
export function buildBootstrappedStatsigInstanceKey(
  sdkKeyPrefix: string,
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  enableStatsigEventLogging: boolean,
  experimentValues: Record<string, Record<string, unknown>> = {},
): string {
  const gateKey = JSON.stringify(
    Object.keys(gateValues)
      .sort()
      .map((name) => [name, gateValues[name] ?? false]),
  )
  const experimentKey = JSON.stringify(experimentValues)
  const userKey = JSON.stringify(user)
  const loggingKey = enableStatsigEventLogging ? '1' : '0'
  return `${sdkKeyPrefix}:${userKey}:${gateKey}:${experimentKey}:${loggingKey}`
}
