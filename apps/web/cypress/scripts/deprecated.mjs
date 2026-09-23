#!/usr/bin/env node
/**
 * Cypress E2E was migrated to Playwright (`src/**/*.e2e.test.ts`).
 * See cypress/ARCHIVED.md and docs/E2E-artifacts.md.
 */
console.error(`
Cypress harness is archived. Use Playwright instead:

  yarn workspace @uniswap/interface playwright:test
  yarn workspace @uniswap/interface playwright:smoke
  yarn workspace @uniswap/interface playwright:test:live-backend
  yarn workspace @uniswap/interface playwright:smoke:production

Migration map: cypress/ARCHIVED.md
`)
process.exit(1)
