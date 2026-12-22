/**
 * JSON keys injected into the ECS task from Secrets Manager.
 * Values must match `backend` process.env names (see `src/config/env.ts`).
 */
export const BACKEND_SECRET_ENV_KEYS = [
  'SESSION_SECRET',
  'API_KEY',
  'TRADING_API_KEY',
  'UNISWAP_X_API_KEY',
  'DATABASE_URL',
  'DATABASE_PASSWORD',
  'REDIS_PASSWORD',
  'THEGRAPH_API_KEY',
  'ALCHEMY_API_KEY',
  'BLOCKAID_API_KEY',
  'TRM_EXTERNAL_API_KEY',
  'FEEDATA_EXTERNAL_API_KEY',
  'COINGECKO_API_KEY',
] as const

export type BackendSecretEnvKey = (typeof BACKEND_SECRET_ENV_KEYS)[number]

export function buildBackendSecretTemplate(): Record<BackendSecretEnvKey, string> {
  return Object.fromEntries(BACKEND_SECRET_ENV_KEYS.map((key) => [key, 'REPLACE_ME'])) as Record<
    BackendSecretEnvKey,
    string
  >
}
