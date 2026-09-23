/**
 * Local Statsig proxy: tier-specific rules aligned with
 * `packages/uniswap/src/features/gating/getStatsigEnvName.ts` (`StatsigEnvName` / `environment.tier`).
 *
 * Priority for gates (see `statsig.ts`): global `FEATURE_FLAG_*` env → tier override here →
 * `DEFAULT_FEATURE_FLAGS` → default enabled.
 */

import { DynamicConfigs } from './gatingConfigs.js'
import type { StatsigEnvironmentTierValue } from '../utils/statsigTier.js'
import { resolveKnownStatsigTier } from '../utils/statsigTier.js'

/** Gate names are Statsig slugs — must match `gatingFlags.ts` / interface `flags.ts`. */
const TIER_GATE_OVERRIDES: Record<StatsigEnvironmentTierValue, Record<string, boolean>> = {
  /**
   * Local dev / default tier: internal test gate on; common product gates on for full local UX
   * (overridable via FEATURE_FLAG_* env, which takes priority in statsig.ts).
   */
  development: {
    dummy_flag_test: true,
    embedded_wallet: true,
    'smart-wallet': true,
    uniswapx: true,
    gql_token_lists: true,
    'mev-blocker': true,
  },
  beta: {
    dummy_flag_test: true,
  },
  /**
   * Interface web staging (beta host): QA-oriented — internal test gate on; third-party pixels off for local safety.
   */
  staging: {
    dummy_flag_test: true,
    google_conversion_tracking: false,
    twitter_conversion_tracking: false,
    conversion_tracking: false,
  },
  /**
   * Production-shaped tier: internal test gate off; marketing / conversion gates off unless enabled elsewhere.
   */
  production: {
    dummy_flag_test: false,
    google_conversion_tracking: false,
    twitter_conversion_tracking: false,
    conversion_tracking: false,
  },
}

/** Shallow overlays on dynamic config objects (configName → partial value). Keys match `DynamicConfigs`. */
const TIER_DYNAMIC_CONFIG_OVERLAYS: Partial<
  Record<StatsigEnvironmentTierValue, Partial<Record<string, Record<string, unknown>>>>
> = {
  staging: {
    [DynamicConfigs.Swap]: {
      /** Staging: more tolerant timeout for slower preview infra */
      tradingApiSwapRequestMs: 45000,
    },
  },
  production: {
    [DynamicConfigs.Swap]: {
      tradingApiSwapRequestMs: 30000,
    },
  },
}

const PRIVATE_RPC_EXPERIMENT_TIER_OVERLAYS: Partial<Record<StatsigEnvironmentTierValue, Record<string, unknown>>> = {
  staging: { refund_percent: 55 },
  production: { refund_percent: 50 },
  development: { refund_percent: 52 },
  beta: { refund_percent: 52 },
}

/**
 * Tier-only gate override. `undefined` = fall through to defaults (not “false”).
 */
export function getTierGateOverride(
  gateName: string,
  resolvedTier: StatsigEnvironmentTierValue | undefined,
): boolean | undefined {
  if (!resolvedTier) {
    return undefined
  }
  const row = TIER_GATE_OVERRIDES[resolvedTier]
  if (!row || !(gateName in row)) {
    return undefined
  }
  return row[gateName]
}

/**
 * Merge base dynamic config (from `gatingConfigs`) with tier overlay for one config name.
 */
export function mergeDynamicConfigForTier(
  base: Record<string, unknown>,
  configName: string,
  rawTier: string | undefined,
): Record<string, unknown> {
  const resolved = resolveKnownStatsigTier(rawTier)
  if (!resolved) {
    return base
  }
  const overlay = TIER_DYNAMIC_CONFIG_OVERLAYS[resolved]?.[configName]
  if (!overlay || typeof overlay !== 'object') {
    return base
  }
  return { ...base, ...overlay }
}

/**
 * Merge `private_rpc` experiment defaults + env JSON + tier overlay (staging vs production refund curve).
 */
export function mergePrivateRpcExperimentForTier(
  base: Record<string, unknown>,
  rawTier: string | undefined,
): Record<string, unknown> {
  const resolved = resolveKnownStatsigTier(rawTier)
  if (!resolved) {
    return base
  }
  const overlay = PRIVATE_RPC_EXPERIMENT_TIER_OVERLAYS[resolved]
  if (!overlay) {
    return base
  }
  return { ...base, ...overlay }
}
