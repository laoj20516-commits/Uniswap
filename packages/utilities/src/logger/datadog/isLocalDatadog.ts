/**
 * Offline “Datadog-shaped” observability: log / warn / info / errors / redux actions are stored in-memory
 * instead of sending to Datadog cloud.
 *
 * Enable via any of:
 * - `REACT_APP_LOCAL_DATADOG=true` (web / universal build inject)
 * - `LOCAL_DATADOG=true` (CI / shell / Metro env)
 * - `LOCAL_DATADOG` in `.env.defaults` for React Native (resolved into app config and passed to {@link markLocalDatadogObservabilityFromApp})
 *
 * Env vars are evaluated first when explicitly `"true"` (case-insensitive).
 *
 * This is **not** a datadog-agent or intake-API compatible server—only a dev-friendly local sink.
 */

/** Set from {@link packages/uniswap/src/config.ts} when the aggregated config flag is computed (RN dotenv + env OR). */
let aggregateEnabledFromAppConfig = false

/** Called once from app config module load so Metro/dotenv-only builds match {@link Config.localDatadogObservability}. */
export function markLocalDatadogObservabilityFromApp(enabled: boolean): void {
  aggregateEnabledFromAppConfig = enabled
}

function envIndicatesLocalDatadog(): boolean {
  if (typeof process === 'undefined') {
    return false
  }
  const reactApp = process.env.REACT_APP_LOCAL_DATADOG
  const local = process.env.LOCAL_DATADOG
  return (
    (typeof reactApp === 'string' && reactApp.toLowerCase() === 'true') ||
    (typeof local === 'string' && local.toLowerCase() === 'true')
  )
}

export function isLocalDatadogObservabilityMode(): boolean {
  if (envIndicatesLocalDatadog()) {
    return true
  }
  return aggregateEnabledFromAppConfig === true
}
