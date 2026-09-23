import { USDT_ARBITRUM_ONE } from 'uniswap/src/constants/tokens'
import { NATIVE_CHAIN_ID } from '../../src/constants/tokens'
import { getTestSelector, getTestSelectorStartsWith, TestID, EXPLORE_TOKEN_TABLE_ROW_PREFIX, tokenExploreTableRowTestId, tokensNetworkFilterOptionTestId } from '../utils'

describe.skip('Token explore (migrated → src/pages/Explore/TokenExplore.e2e.test.ts)', () => {
  before(() => {
    cy.visit('/')
  })

  it('should load token leaderboard', () => {
    cy.visit('/explore/tokens/ethereum')
    cy.get(getTestSelectorStartsWith(EXPLORE_TOKEN_TABLE_ROW_PREFIX)).its('length').should('be.greaterThan', 0)

    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)))
      .find(getTestSelector(TestID.TokenName))
      .should('include.text', 'Ether')
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)))
      .find(getTestSelector(TestID.ExploreTableVolumeCell))
      .should('include.text', '$')
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)))
      .find(getTestSelector(TestID.ExploreTablePriceCell))
      .should('include.text', '$')
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)))
      .find(getTestSelector(TestID.ExploreTableFdvCell))
      .should('include.text', '$')

    // TODO(WEB-3844): test the default sorting by checking the column headers
  })

  it('should update when time window toggled', () => {
    cy.visit('/explore/tokens/ethereum')
    cy.get(getTestSelector(TestID.TimeSelector)).should('contain', '1D')
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)))
      .find(getTestSelector(TestID.ExploreTableVolumeCell))
      .then(function ($elem) {
        cy.wrap($elem.text()).as('dailyEthVol')
      })
    cy.get(getTestSelector(TestID.TimeSelector)).click()
    cy.get(getTestSelector(TestID.VolumeTimeFrameYear)).first().click()
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)))
      .find(getTestSelector(TestID.ExploreTableVolumeCell))
      .then(function ($elem) {
        cy.wrap($elem.text()).as('yearlyEthVol')
      })
    cy.get('@dailyEthVol').should('not.equal', cy.get('@yearlyEthVol'))
  })

  it('should navigate to token detail page when row clicked', () => {
    cy.visit('/explore/tokens/ethereum')
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID))).click({ force: true })
    cy.url().should('match', /\/explore\/tokens\/ethereum\/NATIVE/)
  })

  it('should update when global network changed', () => {
    cy.visit('/explore/tokens/ethereum')
    cy.get(getTestSelector(TestID.TokensNetworkFilterSelected))
      .invoke('attr', 'alt')
      .should('eq', `Ethereum logo`)
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID))).should('exist')

    // note: cannot switch global chain via UI because we cannot approve the network switch
    // in metamask modal using plain cypress. this is a workaround.
    cy.visit('/explore/tokens/optimism')
    cy.get(getTestSelector(TestID.TokensNetworkFilterSelected))
      .invoke('attr', 'alt')
      .should('eq', `Optimism logo`)
    cy.get(getTestSelector(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)))
      .find(getTestSelector(TestID.ExploreTableNameCell))
      .should('include.text', 'Ethereum')
  })

  it('should update when token explore table network changed', () => {
    cy.visit('/explore/tokens/ethereum')
    cy.get(getTestSelector(TestID.TokensNetworkFilterSelected)).click()
    cy.get(getTestSelector(tokensNetworkFilterOptionTestId("optimism"))).first().click()
    cy.get(getTestSelector(TestID.TokensNetworkFilterSelected))
      .invoke('attr', 'alt')
      .should('eq', `Optimism logo`)
  })

  it('should show a L2 token even if the user is connected to a different network', () => {
    cy.viewport(1200, 800)
    cy.visit('/explore/tokens/ethereum')
    cy.get(getTestSelector(TestID.TokensNetworkFilterSelected)).click()
    cy.get(getTestSelector(tokensNetworkFilterOptionTestId("arbitrum"))).first().click()
    cy.get(getTestSelector(TestID.TokensNetworkFilterSelected))
      .invoke('attr', 'alt')
      .should('eq', `Arbitrum logo`)
    cy.get(getTestSelector(tokenExploreTableRowTestId(USDT_ARBITRUM_ONE.address))).click()
    cy.get(`#swap-currency-output .token-symbol-container`).should('contain.text', 'USDT')
  })
})
