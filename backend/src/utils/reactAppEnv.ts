/**
 * Backend reads for cross-package `REACT_APP_*` (see ENV_LAYERING_STANDARD.md).
 * Server-only keys (`BACKEND_*`, `RPC_URL_*`, …) stay on `process.env` / `config/env.ts`.
 */
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv.js'

export { readReactAppEnvVar }

export function readReactAppEnvTrimmed(key: string): string {
  return (readReactAppEnvVar(key) ?? '').trim()
}

/** Non-`REACT_APP_` server key first, then shared CRA key via access layer. */
export function readEnvWithReactAppFallback(serverKey: string, reactAppKey: string): string {
  const server = (process.env[serverKey] ?? '').trim()
  if (server) {
    return server
  }
  return readReactAppEnvTrimmed(reactAppKey)
}
