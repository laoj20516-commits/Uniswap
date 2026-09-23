import { getTestSelector, TestID } from '../utils'

describe('translations', () => {
  // TODO re-enable web test
  it.skip('loads locale from the query param', () => {
    cy.visit('/?lng=fr-FR')
    cy.contains('Échanger')
    cy.contains('Uniswap disponible en : English')
  })

  // TODO re-enable web test
  it.skip('loads locale from menu', () => {
    cy.visit('/')
    cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
    cy.get(getTestSelector(TestID.WalletSettings)).click()
    cy.get(getTestSelector(TestID.WalletLanguageItem)).contains('français').click({ force: true })
    cy.location('search').should('match', /\?lng=fr-FR$/)
    cy.contains('Échanger')
    cy.contains('Uniswap disponible en : English')
  })
})
