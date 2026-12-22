/**
 * Ensures a small allowlist of `REACT_APP_*` (and related) variables exist in the **Cypress Node
 * process** after `dotenv` loads `.env.defaults`, including when that file is missing in CI.
 *
 * - Fills only when the value is missing or empty (`''`), so explicit CI/shell env still wins.
 * - Values mirror the local-dev section of the monorepo root `.env.defaults` (see comments there).
 *
 * **Bundled app:** CRA inlines `REACT_APP_*` at **webpack build / dev-server start**. These defaults
 * do not change an already-built bundle. Start the app with the same env (e.g. root `.env.defaults`
 * via your dev script) so browser behavior matches `cy.env('REACT_APP_*')` in specs (allowCypressEnv: false).
 */

const REACT_APP_ENV_FALLBACKS: Record<string, string> = {
  DOMAIN: 'http://127.0.0.1:3000',
  PUBLIC_ORIGIN: 'http://127.0.0.1:3000',
  REACT_APP_DOMAIN: 'http://127.0.0.1:3000',
  REACT_APP_USE_LOCAL_WEB_IMAGES: 'true',
  REACT_APP_CHART_PRICE_FIXTURE: 'true',
  REACT_APP_CONNECT_REST_EXPLORE_FIXTURE: 'true',
  REACT_APP_RPC_USE_BACKEND_PROXY: 'true',
  REACT_APP_LOCAL_ANVIL_FORK: 'true',
  REACT_APP_LOCAL_ANVIL_RPC_1: 'http://127.0.0.1:8545',
  REACT_APP_LOCAL_ANVIL_RPC_8453: 'http://127.0.0.1:8546',
  REACT_APP_IS_UNISWAP_INTERFACE: 'true',
  REACT_APP_GATING_USE_LOCAL: '1',
  GATING_USE_LOCAL: '1',
  REACT_APP_STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
}

/** Keys merged into `defineConfig({ env })` — read in specs with `cy.env(key)` (see `primeMergedCyEnv`). */
export const CYPRESS_MERGED_ENV_KEYS = Object.keys(REACT_APP_ENV_FALLBACKS) as readonly string[]

function isUnset(value: string | undefined): boolean {
  return value === undefined || value === ''
}

/**
 * Mutates `target` (default `process.env`) and returns a string snapshot of the same keys for
 * `defineConfig({ env })` so specs can read `cy.env('REACT_APP_*')`.
 */
export function applyReactAppEnvDefaultsForCypress(
  target: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const snapshot: Record<string, string> = {}
  for (const [key, fallback] of Object.entries(REACT_APP_ENV_FALLBACKS)) {
    if (isUnset(target[key])) {
      target[key] = fallback
    }
    const v = target[key]
    if (v !== undefined) {
      snapshot[key] = v
    }
  }
  return snapshot
}
