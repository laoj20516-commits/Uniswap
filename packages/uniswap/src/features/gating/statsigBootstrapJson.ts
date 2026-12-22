import type { GateEvaluation } from '@statsig/client-core'
import type { StatsigUser } from '@statsig/react-bindings'

/** Same stable key as {@link StatsigTestProvider}; not a real Statsig project key. */
export const JEST_STATSIG_SDK_KEY = 'client-jest-bootstrap-only'

/** Experiment / dynamic-config values for Jest bootstrap (`getExperiment` / `getExperimentValue`). */
export type StatsigBootstrapExperimentValues = Record<string, Record<string, unknown>>

function sortedGateEntries(gateValues: Record<string, boolean>): [string, boolean][] {
  return Object.keys(gateValues)
    .sort()
    .map((name) => [name, gateValues[name] ?? false] as [string, boolean])
}

/**
 * In-memory Statsig `/initialize`-style payload for Jest (matches {@link StatsigTestProvider}).
 * Optional {@link experimentValues} populate `dynamic_configs` so production `getExperimentValue` works
 * without mocking `uniswap/src/features/gating/hooks`.
 */
export function buildStatsigBootstrapJson(
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  experimentValues: StatsigBootstrapExperimentValues = {},
): string {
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

  const dynamic_configs: Record<string, unknown> = {}
  for (const name of Object.keys(experimentValues).sort()) {
    dynamic_configs[name] = {
      name,
      value: experimentValues[name] ?? {},
      rule_id: 'jest_bootstrap',
      id_type: 'userID',
      secondary_exposures: [],
      is_user_in_experiment: true,
      is_experiment_active: true,
    }
  }

  return JSON.stringify({
    has_updates: true,
    feature_gates,
    dynamic_configs,
    layer_configs: {},
    time: Date.now(),
    hash_used: 'none' as const,
    user,
  })
}
