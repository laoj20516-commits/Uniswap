import { getTestSelector, TestID } from '../../utils'

describe.skip('mini-portfolio pools tab (migrated → src/pages/MiniPortfolio/MiniPortfolioPools.e2e.test.ts)', () => {
  beforeEach(() => {
    cy.visit('/swap')
    cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
  })

  it('shows empty pools state when ListPositions returns no positions', () => {
    cy.interceptListPositions({
      openFixture: 'mini-portfolio/list_positions_empty.json',
      closedFixture: 'mini-portfolio/list_positions_empty.json',
    })

    cy.get(getTestSelector(TestID.MiniPortfolioNavbar)).contains(/Pools|资金池|資產池/i).click()
    cy.get(getTestSelector(TestID.MiniPortfolioPage)).contains(/No pools yet|还没有资金池|尚未有資產池/i)
  })

  it('renders liquidity positions from ListPositions REST mock', () => {
    cy.interceptListPositions()

    cy.get(getTestSelector(TestID.MiniPortfolioNavbar)).contains(/Pools|资金池|資產池/i).click()
    cy.get(getTestSelector(TestID.MiniPortfolioPage)).contains('ETH').should('exist')
    cy.get(getTestSelector(TestID.MiniPortfolioPage)).contains('USDT').should('exist')
    cy.get(getTestSelector(TestID.MiniPortfolioPage)).contains('Position').should('exist')
  })
})
