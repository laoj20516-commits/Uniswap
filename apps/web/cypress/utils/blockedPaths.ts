import { getTestSelector, TestID } from './index'
import { CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS, withVisitCacheBust } from './walletAutoConnect'

/**
 * Inject `x:blocked-paths` before navigation (Playwright parity: `src/playwright/utils/blockedPaths.ts`).
 */
export function visitWithBlockedPathsMeta(
  url: string,
  blockedPathsContent: string,
  options?: Partial<Cypress.VisitOptions>,
): void {
  cy.visit(withVisitCacheBust(url), {
    ...options,
    timeout: options?.timeout ?? CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS,
    onBeforeLoad(win) {
      options?.onBeforeLoad?.(win)
      const meta = win.document.createElement('meta')
      meta.setAttribute('property', 'x:blocked-paths')
      meta.setAttribute('content', blockedPathsContent)
      win.document.head.appendChild(meta)
    },
  })
  cy.get(getTestSelector(TestID.Web3StatusConnected), {
    timeout: CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  }).should('be.visible')
}
