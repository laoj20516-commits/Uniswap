/**
 * Load .env.defaults before any other test setup so Jest tests use the same config as local dev.
 * Must be imported first in setupTests.ts (override: false so CI or env can still override).
 *
 * Cypress E2E does **not** import this file; the Cypress **Node** runner loads the same file from
 * `apps/web/cypress.config.ts` so `baseUrl` / env match. Missing `REACT_APP_*` keys are then filled
 * from `apps/web/cypress/reactAppEnvDefaults.ts` (exposed to specs as `cy.env('REACT_APP_*')`). Browser-side
 * E2E hooks live in `cypress/support/setupTests.ts` (intercepts / Hardhat — not parallel to Jest’s setup.js).
 */
import path from 'path'
import dotenv from 'dotenv'

const repoRoot = path.resolve(__dirname, '..', '..', '..')
for (const [name, override] of [
  ['.env.defaults', false],
  ['.env', true],
  ['.env.local', true],
] as const) {
  dotenv.config({ path: path.join(repoRoot, name), override })
}
