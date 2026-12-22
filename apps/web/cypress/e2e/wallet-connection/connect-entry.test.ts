import { getTestSelector, TestID } from '../../utils'

/**
 * @deprecated Migrated to Playwright: `src/pages/App/WalletConnection.entry.e2e.test.ts`
 * and `WalletConnection.connect.e2e.test.ts` (`eagerlyConnect=false` + Connect → WalletModal).
 *
 * Historical issue: this suite visited `/` without disabling eager connect, so Hardhat’s
 * injected provider often auto-connected. Specs then branched on “already connected” and
 * never exercised the production Connect click path.
 */
describe.skip('wallet connect entry (migrated → src/pages/App/WalletConnection.entry.e2e.test.ts)', () => {
  it('shows either Connect or an already-connected wallet control', () => {
    cy.visit('/')
    cy.get('body').then(($body) => {
      const hasConnect = $body.find(getTestSelector(TestID.NavbarConnectWallet)).length > 0
      const hasConnected = $body.find(getTestSelector(TestID.Web3StatusConnected)).length > 0
      expect(hasConnect || hasConnected, 'navbar should expose wallet UI').to.eq(true)
    })
  })

  it('opens the wallet modal when Connect is visible and clicked', () => {
    cy.visit('/')
    cy.get('body').then(($body) => {
      if ($body.find(getTestSelector(TestID.NavbarConnectWallet)).length === 0) {
        cy.get(getTestSelector(TestID.Web3StatusConnected)).should('exist')
        return
      }
      cy.get(getTestSelector(TestID.NavbarConnectWallet)).click({ force: true })
      cy.get(getTestSelector(TestID.WalletModal)).should('be.visible')
    })
  })
})
