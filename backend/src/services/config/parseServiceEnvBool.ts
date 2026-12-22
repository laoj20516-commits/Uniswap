/**
 * Shared env boolean parsing for `load*Config()` across backend (services/config, routes/tradingApi/config, graphql/...).
 * Aligns with `.env.defaults` / `env.example`: `true`/`1`/`yes`/`on` → true, `false`/`0`/`no`/`off` → false.
 * Missing or empty → `defaultValue`; unrecognized string → `defaultValue`.
 */

export function parseServiceEnvBoolFromRaw(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw === '') {
    return defaultValue
  }
  const v = raw.trim().toLowerCase()
  if (v === 'true' || v === '1' || v === 'yes' || v === 'on') {
    return true
  }
  if (v === 'false' || v === '0' || v === 'no' || v === 'off') {
    return false
  }
  return defaultValue
}

export function parseServiceEnvBool(envKey: string, defaultValue: boolean): boolean {
  return parseServiceEnvBoolFromRaw(process.env[envKey], defaultValue)
}
