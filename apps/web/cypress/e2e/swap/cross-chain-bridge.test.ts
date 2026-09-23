/**
 * Cypress parity for minimal cross-chain checklist (Trading API stubbed).
 * Playwright: apps/web/src/pages/Swap/CrossChainBridge.e2e.test.ts
 */
import bridgeQuote from '../../../src/playwright/fixtures/crossChainBridgeQuote.json'
import swappableTokens from '../../../src/playwright/fixtures/crossChainSwappableTokens.json'
import { getTestSelector, TestID } from '../../utils'

const NATIVE_PLACEHOLDER = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
const MAINNET_ETH = `1-${NATIVE_PLACEHOLDER}`
const UNICHAIN_ETH = `130-${NATIVE_PLACEHOLDER}`

function stubCrossChainTradingApi(): void {
  cy.intercept('GET', '**/v1/swappable_tokens*', {
    statusCode: 200,
    body: swappableTokens,
  }).as('swappableTokens')
  cy.intercept('POST', '**/v1/quote', {
    statusCode: 200,
    body: bridgeQuote,
  }).as('bridgeQuote')
}

describe.skip('Cross-chain bridge (stubbed) (migrated → src/pages/Swap/CrossChainBridge.e2e.test.ts)', () => {
  it('shows bridge route pill for mainnet ETH → Unichain ETH', () => {
    stubCrossChainTradingApi()
    cy.visit(
      `/swap?eagerlyConnect=false&inputCurrency=${MAINNET_ETH}&outputCurrency=${UNICHAIN_ETH}`,
    )
    cy.get(getTestSelector(TestID.SwapBridgeRoutePillDismiss)).should('be.visible')
    cy.contains('Ethereum')
    cy.contains('Unichain')
  })
})
