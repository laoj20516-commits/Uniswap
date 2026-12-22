import { getTestSelector, TestID } from './index'

/** Match Playwright `SWAP_E2E_PAGE_READY_TIMEOUT_MS` (~90s); cold portfolio GraphQL can lag connect UI. */
export const CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS = 90_000

/** Append a cache-busting query param so Cypress revisits run app bootstrap without CRA full reload. */
export function withVisitCacheBust(url: string): string {
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}_cy=${Date.now()}`
}

/**
 * Cypress E2E: visit and wait for Hardhat auto-connect (`CypressHardhatAutoConnect`).
 * Playwright parity: `playwright/utils/walletAutoConnect.ts`.
 */
export function visitWithWalletAutoConnected(
  url: string,
  options?: Partial<Cypress.VisitOptions>,
): void {
  cy.visit(withVisitCacheBust(url), {
    timeout: CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS,
    ...options,
  })
  cy.get(getTestSelector(TestID.Web3StatusConnected), {
    timeout: CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  }).should('be.visible')
}
