import type { GateEvaluation } from '@statsig/client-core'
import type { StatsigUser } from '@statsig/react-bindings'

/** Same stable key as {@link StatsigTestProvider}; not a real Statsig project key. */
export const JEST_STATSIG_SDK_KEY = 'client-jest-bootstrap-only'

function sortedGateEntries(gateValues: Record<string, boolean>): [string, boolean][] {
  return Object.keys(gateValues)
    .sort()
    .map((name) => [name, gateValues[name] ?? false] as [string, boolean])
}

/**
 * In-memory Statsig `/initialize`-style payload for Jest (matches {@link StatsigTestProvider}).
 */
export function buildStatsigBootstrapJson(user: StatsigUser, gateValues: Record<string, boolean>): string {
  const feature_gates: Record<string, GateEvaluation> = {}
  for (const [name, value] of sortedGateEntries(gateValues)) {
    feature_gates[name] = {
      name,
      value,
      rule_id: 'jest_bootstrap',
      id_type: 'userID',
      secondary_exposures: [],
    }
  }
  return JSON.stringify({
    has_updates: true,
    feature_gates,
    dynamic_configs: {},
    layer_configs: {},
    time: Date.now(),
    hash_used: 'none' as const,
    user,
  })
}
