import { getTestSelector, TestID } from '../utils'

describe.skip('Token explore filter (migrated → src/pages/Explore/TokenExploreFilter.e2e.test.ts)', () => {
  beforeEach(() => {
    cy.visit('/explore/tokens')
  })

  function aliasFilteredTokens(filter: string) {
    cy.get(getTestSelector(TestID.TokenName)).then((tokens) => {
      cy.wrap(
        Array.from(tokens).filter((token) => token.innerText.toLowerCase().includes(filter)),
      ).as('filteredTokens')
    })
  }

  function searchFor(filter: string) {
    cy.get(getTestSelector(TestID.ExploreTokensSearchInput)).clear().type(filter).type('{enter}')
    // wait for it to finish the filtered render
    cy.get(getTestSelector(TestID.TokenName)).first().contains(filter, {
      matchCase: false,
    })
  }

  it('should filter correctly by dai search term', () => {
    aliasFilteredTokens('dai')
    searchFor('dai')

    cy.get('@filteredTokens').then((filteredTokens) => {
      const filteredTokenTexts = Cypress.$(filteredTokens)
        .map((_i, token) => token.innerText)
        .get()

      cy.get(getTestSelector(TestID.TokenName)).then((tokens) => {
        const tokenTexts = Cypress.$(tokens)
          .map((_i, token) => token.innerText)
          .get()

        const firstToken = [tokenTexts[0]]

        cy.wrap(firstToken).should('deep.equal', filteredTokenTexts)
      })
    })
  })
})
