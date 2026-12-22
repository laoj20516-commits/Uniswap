import { getTestSelector } from '../../utils'

/**
 * Browser E2E for the real connect affordance. Complements Jest unit tests on `useConnect` / wagmi mocks.
 * When Cypress runs with an injected wallet (e.g. hardhat), the app may already be connected — we branch on that.
 */
describe('wallet connect entry', () => {
  it('shows either Connect or an already-connected wallet control', () => {
    cy.visit('/')
    cy.get('body').then(($body) => {
      const hasConnect = $body.find(getTestSelector('navbar-connect-wallet')).length > 0
      const hasConnected = $body.find(getTestSelector('web3-status-connected')).length > 0
      expect(hasConnect || hasConnected, 'navbar should expose wallet UI').to.eq(true)
    })
  })

  it('opens the wallet modal when Connect is visible and clicked', () => {
    cy.visit('/')
    cy.get('body').then(($body) => {
      if ($body.find(getTestSelector('navbar-connect-wallet')).length === 0) {
        cy.get(getTestSelector('web3-status-connected')).should('exist')
        return
      }
      cy.get(getTestSelector('navbar-connect-wallet')).click({ force: true })
      cy.get(getTestSelector('wallet-modal')).should('be.visible')
    })
  })
})
