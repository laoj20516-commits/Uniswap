import { CYPRESS_MERGED_ENV_KEYS } from '../reactAppEnvDefaults'

/**
 * Primes merged `defineConfig({ env })` values onto the Cypress command queue so specs and hooks
 * can read them with `cy.env('KEY')` / `cy.env([...keys])` (allowCypressEnv: false).
 *
 * Specs may also call **`cy.primeMergedCyEnv()`** inside a single `it()` to re-pull the same snapshot.
 */
export function primeMergedCyEnv(): Cypress.Chainable<Record<string, string>> {
  return cy.env([...CYPRESS_MERGED_ENV_KEYS])
}
