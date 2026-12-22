/* eslint-env node */
/**
 * Jest **root** config when starting Jest from the monorepo root (does not change `cwd`).
 * Lives under `config/jest-presets` with the rest of shared Jest tooling.
 *
 * Prefer (same as CI / turbo): `yarn workspace @uniswap/interface test -- <pattern>`
 * or `cd apps/web && npx jest <pattern>` — those use `apps/web/jest.config.cjs` directly.
 *
 * Convenience (`testTimeout` is root-only for Jest 29 when using `projects`):
 *   yarn web:test:jest -- apps/web/src/hooks/useConnect.test.tsx
 *   (`yarn web:test:jest` runs `scripts/run-web-root-jest.cjs` so PowerShell won’t flag Jest stderr as errors.)
 */
const path = require('path')
const { WEB_APP_JEST_TEST_TIMEOUT_MS } = require('./web-app-jest.cjs')

module.exports = {
  testTimeout: WEB_APP_JEST_TEST_TIMEOUT_MS,
  projects: [path.join(__dirname, '../../../apps/web')],
}
