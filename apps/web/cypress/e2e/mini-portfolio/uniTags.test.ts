import { getTestSelector, TestID } from '../../utils'

describe.skip('Uni tags support (migrated → src/pages/MiniPortfolio/MiniPortfolioUniTags.*.e2e.test.ts)', () => {
  beforeEach(() => {
    const unitagSpy = cy.spy().as('unitagSpy')
    cy.intercept(/gateway.uniswap.org\/v2\/address/, (req) => {
      unitagSpy(req)
    })
    cy.visit('/swap')
  })

  it('shows address if no Unitag or ENS exists', () => {
    const unusedAccount = '0xF030EaA01aFf57A23483dC8A1c3550d153be69Fb'
    cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
    cy.window().then((win) => win.ethereum.emit('accountsChanged', [unusedAccount]))
    cy.get(getTestSelector(TestID.AccountDrawerStatus)).within(() => {
      cy.contains('0xF030...69Fb').should('be.visible')
    })
  })

  it('shows Unitag, followed by address, if Unitag exists but not ENS', () => {
    cy.intercept(/address/, { fixture: 'mini-portfolio/unitag.json' })
    const accountWithUnitag = '0xF030EaA01aFf57A23483dC8A1c3550d153be69Fb'
    cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
    cy.window().then((win) => win.ethereum.emit('accountsChanged', [accountWithUnitag]))
    cy.get(getTestSelector(TestID.AccountDrawerStatus)).within(() => {
      cy.contains('hayden').should('be.visible')
      cy.contains('0xF030...69Fb').should('be.visible')
    })
  })

  it('shows ENS, followed by address, if ENS exists but not Unitag', () => {
    const haydenAccount = '0x50EC05ADe8280758E2077fcBC08D878D4aef79C3'
    const haydenENS = 'hayden.eth'
    cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
    cy.window().then((win) => win.ethereum.emit('accountsChanged', [haydenAccount]))
    cy.get(getTestSelector(TestID.AccountDrawerStatus)).within(() => {
      cy.contains(haydenENS).should('be.visible')
      cy.contains('0x50EC...79C3').should('be.visible')
    })
  })

  it('shows Unitag as primary identifier when user has both Unitag and ENS', () => {
    cy.intercept(/address/, { fixture: 'mini-portfolio/unitag.json' })
    const haydenAccount = '0x50EC05ADe8280758E2077fcBC08D878D4aef79C3'
    const haydenUnitag = 'hayden'
    const haydenENS = 'hayden.eth'
    cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
    cy.window().then((win) => win.ethereum.emit('accountsChanged', [haydenAccount]))
    cy.get(getTestSelector(TestID.AccountDrawerStatus)).within(() => {
      cy.contains(haydenUnitag).should('be.visible')
      cy.contains(haydenENS).should('not.exist')
      cy.contains('0x50EC...79C3').should('be.visible')
    })
  })
})
