import { _DJB2, type GateEvaluation } from '@statsig/client-core'
import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'

/** Subset of backend `POST /v1/statsig-proxy/initialize` / local `statsig.ts` response. */
export type StatsigInitializePayload = {
  feature_gates?: Record<
    string,
    {
      name?: string
      value?: boolean
      rule_id?: string
      ruleID?: string
      id_type?: string
      idType?: string
      secondary_exposures?: unknown[]
      secondaryExposures?: unknown[]
      groupName?: string
    }
  >
  dynamic_configs?: Record<
    string,
    {
      name?: string
      value?: Record<string, unknown>
      rule_id?: string
      ruleID?: string
      id_type?: string
      idType?: string
      secondary_exposures?: unknown[]
      secondaryExposures?: unknown[]
    }
  >
  layer_configs?: Record<string, unknown>
  has_updates?: boolean
  time?: number
}

const EMPTY_SECONDARY_EXPOSURES: GateEvaluation['secondary_exposures'] = []

function normalizeSecondaryExposures(
  snake?: unknown[],
  camel?: unknown[],
): GateEvaluation['secondary_exposures'] {
  const raw = snake ?? camel
  if (!raw?.length) {
    return EMPTY_SECONDARY_EXPOSURES
  }
  return raw as GateEvaluation['secondary_exposures']
}

/**
 * Normalize gate fields from production gateway (snake_case) or local backend (camelCase).
 * Matches `@statsig/client-core` `GateEvaluation` used by `dataAdapter.setData` / official bootstrap.
 */
function normalizeGateEvaluation(
  gateName: string,
  gate: NonNullable<StatsigInitializePayload['feature_gates']>[string],
): GateEvaluation {
  return {
    name: gate.name ?? gateName,
    value: gate.value ?? false,
    rule_id: gate.rule_id ?? gate.ruleID ?? 'local_bootstrap',
    id_type: gate.id_type ?? gate.idType ?? 'userID',
    secondary_exposures: normalizeSecondaryExposures(
      gate.secondary_exposures,
      gate.secondaryExposures,
    ),
  }
}

/**
 * Converts a local-backend initialize response into bootstrap JSON for `StatsigClient.dataAdapter.setData`.
 * Aligns camelCase backend fields with the snake_case shape used by {@link buildStatsigBootstrapJson}.
 *
 * Production `@statsig/js-client` looks up gates by **djb2** of the gate name (see Statsig
 * bootstrap docs). Local `fetchLocalStatsigInitialize` requests `hash: 'djb2'`; the backend
 * still returns plain-name keys — re-key here so `checkGate('uniswapx')` resolves.
 */
export function serializeStatsigInitializeBootstrapJson(
  user: StatsigUser,
  initializeResponse: StatsigInitializePayload,
): string {
  const feature_gates: Record<string, GateEvaluation> = {}
  for (const [gateName, gate] of Object.entries(initializeResponse.feature_gates ?? {})) {
    const hashedName = _DJB2(gateName)
    const normalized = normalizeGateEvaluation(gateName, gate)
    feature_gates[hashedName] = { ...normalized, name: hashedName }
  }

  const dynamic_configs: Record<string, unknown> = {}
  for (const [configName, config] of Object.entries(initializeResponse.dynamic_configs ?? {})) {
    const hashedName = _DJB2(configName)
    dynamic_configs[hashedName] = {
      name: hashedName,
      value: config.value ?? {},
      rule_id: config.rule_id ?? config.ruleID ?? 'local_bootstrap',
      id_type: config.id_type ?? config.idType,
      secondary_exposures: normalizeSecondaryExposures(
        config.secondary_exposures,
        config.secondaryExposures,
      ),
    }
  }

  return JSON.stringify({
    has_updates: initializeResponse.has_updates ?? true,
    feature_gates,
    dynamic_configs,
    layer_configs: initializeResponse.layer_configs ?? {},
    time: initializeResponse.time ?? Date.now(),
    hash_used: 'djb2' as const,
    user,
  })
}

/** Extract gate booleans from initialize payload (for instance-key hashing). */
export function gateValuesFromInitializePayload(
  initializeResponse: StatsigInitializePayload,
): Record<string, boolean> {
  const gateValues: Record<string, boolean> = {}
  for (const [gateName, gate] of Object.entries(initializeResponse.feature_gates ?? {})) {
    gateValues[gateName] = gate.value ?? false
  }
  return gateValues
}
