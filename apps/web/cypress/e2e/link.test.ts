// see https://github.com/Uniswap/interface/pull/4115
describe.skip('Link (migrated → src/pages/Link.e2e.test.ts)', () => {
  it('should update route', () => {
    cy.viewport(2000, 1600)
    cy.visit('/swap')
    cy.contains('Pool').click()
    cy.get('[data-cy="join-pool-button"]').should('exist')
  })
})
