/**
 * Statsig JS SDK sends `user.statsigEnvironment.tier` on initialize / evaluations
 * (see `@statsig/client-core` `_normalizeUser` + frontend `statsigBaseConfig.environment.tier`
 * from `packages/uniswap/src/features/gating/getStatsigEnvName.ts`).
 */

/** String values align with `StatsigEnvName` in the interface package */
export const STATSIG_ENVIRONMENT_TIER_VALUES = [
  'beta',
  'development',
  'production',
  'staging',
] as const

export type StatsigEnvironmentTierValue = (typeof STATSIG_ENVIRONMENT_TIER_VALUES)[number]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Reads `user.statsigEnvironment.tier` from a Statsig-style POST body (initialize, check_gate, …).
 */
export function extractStatsigEnvironmentTier(body: unknown): string | undefined {
  if (!isRecord(body)) {
    return undefined
  }
  const user = body.user
  if (!isRecord(user)) {
    return undefined
  }
  const env = user.statsigEnvironment
  if (!isRecord(env)) {
    return undefined
  }
  const tier = env.tier
  if (typeof tier !== 'string') {
    return undefined
  }
  const trimmed = tier.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * True when tier matches the known `StatsigEnvName` values (case-insensitive).
 */
export function isKnownStatsigEnvironmentTier(tier: string | undefined): boolean {
  if (!tier) {
    return false
  }
  const lower = tier.toLowerCase()
  return (STATSIG_ENVIRONMENT_TIER_VALUES as readonly string[]).includes(lower)
}

/**
 * Returns canonical lowercase tier for local rule lookup, or `undefined` if unknown / missing.
 */
export function resolveKnownStatsigTier(tier: string | undefined): StatsigEnvironmentTierValue | undefined {
  if (!tier || !isKnownStatsigEnvironmentTier(tier)) {
    return undefined
  }
  return tier.toLowerCase() as StatsigEnvironmentTierValue
}
