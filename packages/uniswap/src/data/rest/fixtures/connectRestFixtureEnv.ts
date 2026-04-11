/**
 * Runtime Connect REST fixtures (explore + optional pools canonical snapshots).
 * Same idea as `REACT_APP_CHART_PRICE_FIXTURE` + `chartPriceFixture.ts` in apps/web: swap data source via env.
 *
 * JSON files: run `yarn workspace uniswap generate:connect-rest-fixtures`, then copy
 * `packages/uniswap/src/data/rest/fixtures/generated/*.json` → `apps/web/public/connect-rest-fixtures/`
 * (see `public/connect-rest-fixtures/README.md`). Pools snapshots: add `--pools` (or `CONNECT_REST_FIXTURE_INCLUDE_POOLS=1`).
 *
 * Read `REACT_APP_*` via a **dynamic** `process.env[key]` (see `const env` below). Reason: `packages/uniswap`
 * Babel uses `transform-inline-environment-variables`, which freezes `process.env.REACT_APP_FOO` at compile time
 * in Jest/Metro; bracket access stays runtime. Webpack (apps/web) still supplies a real `process.env` object at build time.
 */

const env = process.env as Record<string, string | undefined>

export function isConnectRestExploreFixtureEnabled(): boolean {
  const v = env['REACT_APP_CONNECT_REST_EXPLORE_FIXTURE']
  return v === '1' || v === 'true'
}

/**
 * Base URL for fixture JSON (no trailing slash). Empty → fixture mode inactive (falls back to live /v2).
 * - Explicit: REACT_APP_CONNECT_REST_FIXTURE_BASE_URL (e.g. https://localhost:3000/connect-rest-fixtures)
 * - Browser default: `${window.location.origin}/connect-rest-fixtures`
 */
export function getConnectRestFixtureBaseUrl(): string {
  const explicit = env['REACT_APP_CONNECT_REST_FIXTURE_BASE_URL']?.trim()
  if (explicit) {
    return explicit.replace(/\/$/, '')
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/connect-rest-fixtures`
  }
  return ''
}

/** True when env flag on and we have a URL to fetch from (browser or explicit base). */
export function isConnectRestExploreFixtureActive(): boolean {
  return isConnectRestExploreFixtureEnabled() && getConnectRestFixtureBaseUrl().length > 0
}
