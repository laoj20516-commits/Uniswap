/**
 * Node `process.env` helpers that do **not** import platform `env` (avoids `PlatformSplitStubError` at
 * module scope in non-web/native entrypoints).
 */

/** True when `process.env.NODE_ENV === 'production'` (bundlers / Node builds). */
export function isNodeProductionEnv(): boolean {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'production'
}

/** True when `process.env.NODE_ENV === 'development'` (bundlers / Node builds). */
export function isNodeDevelopmentEnv(): boolean {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'development'
}

/** True when `process.env.NODE_ENV === 'test'`. Prefer {@link isUnitTestRuntime} when Jest markers matter. */
export function isNodeTestEnv(): boolean {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'test'
}

/**
 * True when NODE_ENV is unset, `development`, or `test` — used by Worker/Node debug gates
 * (e.g. config diagnostics) without importing platform-split `env`.
 */
export function isNodeDevelopmentOrTestRuntime(): boolean {
  if (typeof process === 'undefined') {
    return true
  }
  const nodeEnv = process.env?.NODE_ENV?.trim()
  return !nodeEnv || nodeEnv === 'development' || nodeEnv === 'test'
}

/** Read a single env var; returns `undefined` when unset or empty. */
export function readProcessEnvVar(key: string): string | undefined {
  const value = process.env?.[key]
  if (value == null || value === '') {
    return undefined
  }
  return value
}

/** True when env var is a common truthy string (`1` / `true` / `yes` / `on`). */
export function isTruthyProcessEnvFlag(key: string): boolean {
  const raw = readProcessEnvVar(key)?.trim().toLowerCase()
  if (raw == null) {
    return false
  }
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on'
}

/** `ProcessEnv` index signature is read-only in TS; use in Jest teardown/setup only. */
export function setProcessEnvForTests(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key]
    return
  }
  process.env[key] = value
}
