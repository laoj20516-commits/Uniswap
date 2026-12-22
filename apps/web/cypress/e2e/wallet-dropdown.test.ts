import { visitWithBlockedPathsMeta } from '../utils/blockedPaths'
import { getTestSelector, getTokenOptionSelector, TestID, networkButtonTestId } from '../utils'
import {
  CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  visitWithWalletAutoConnected,
} from '../utils/walletAutoConnect'

function openWalletSettings(): void {
  cy.get(getTestSelector(TestID.Web3StatusConnected), {
    timeout: CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  }).click()
  cy.get(getTestSelector(TestID.WalletSettings), {
    timeout: CYPRESS_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  }).click()
}

describe.skip('Wallet Dropdown (migrated → src/pages/App/WalletDropdown.e2e.test.ts)', () => {
  function itChangesTheme() {
    it('should change theme', () => {
      cy.get(getTestSelector(TestID.ThemeLight)).should('be.visible').click()
      cy.get('html', { timeout: 10_000 }).should('have.class', 't_light')

      cy.get(getTestSelector(TestID.ThemeDark)).should('be.visible').click()
      cy.get('html', { timeout: 10_000 }).should('have.class', 't_dark')

      cy.get(getTestSelector(TestID.ThemeAuto)).should('be.visible').click()
      cy.get('html', { timeout: 10_000 }).should('not.have.class', 't_light')
    })
  }

  function itChangesLocale() {
    it('should change locale', () => {
      cy.contains('Uniswap available in: English').should('not.exist')

      cy.get(getTestSelector(TestID.LanguageSettingsButton)).click()

      cy.get(getTestSelector(TestID.WalletLanguageItem)).contains('Afrikaans').click({ force: true })
      cy.location('search').should('include', 'lng=af-ZA')

      cy.get(getTestSelector(TestID.WalletLanguageItem)).contains('English').click({ force: true })
      cy.location('search').should('include', 'lng=en-US')
    })
  }

  describe('connected', () => {
    beforeEach(() => {
      visitWithWalletAutoConnected('/')
      openWalletSettings()
    })
    itChangesTheme()
    itChangesLocale()
  })

  describe('connected uk blocked paths', () => {
    it('should not show buy crypto button in uk', () => {
      visitWithBlockedPathsMeta('/', '/,/nfts,/buy')
      openWalletSettings()
      cy.get(getTestSelector(TestID.WalletBuyCrypto)).should('not.exist')
    })
  })

  describe('do not render buy button when /buy is blocked', () => {
    beforeEach(() => {
      visitWithBlockedPathsMeta('/', '/buy')
      openWalletSettings()
    })

    it('should not render buy button', () => {
      cy.get(getTestSelector(TestID.WalletBuyCrypto)).should('not.exist')
    })
  })

  describe('should change locale with feature flag', () => {
    beforeEach(() => {
      visitWithWalletAutoConnected('/')
      openWalletSettings()
    })
    itChangesLocale()
  })

  describe('testnet toggle', () => {
    it('should toggle testnet visibility', () => {
      visitWithWalletAutoConnected('/swap')
      cy.get('#swap-currency-input .open-currency-select-button').click()
      cy.get(getTestSelector(TestID.ChainSelector)).last().click()
      cy.get(getTestSelector(networkButtonTestId(11155111))).should('not.exist')

      cy.get(getTestSelector(TestID.Web3StatusConnected)).click({ force: true })
      cy.get(getTestSelector(TestID.WalletSettings)).click()
      cy.get(getTestSelector(TestID.TestnetsToggle)).click()
      cy.contains(/^Close$/i).click({ force: true })
      cy.get(getTestSelector(TestID.CloseAccountDrawer)).click()
      cy.get(getTestSelector(TestID.ChooseInputToken)).click()
      cy.get(getTokenOptionSelector(11155111, 'ETH')).should('exist')
    })
  })

  describe('disconnected', () => {
    it('wallet settings should not be accessible', () => {
      visitWithWalletAutoConnected('/')
      cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
      cy.get(getTestSelector(TestID.WalletDisconnect)).click()
      cy.get(getTestSelector(TestID.WalletDisconnect)).should('contain', 'Disconnect')
      cy.get(getTestSelector(TestID.WalletDisconnect)).click()
      cy.get(getTestSelector(TestID.WalletSettings)).should('not.exist')
    })
  })

  // TODO(WEB-3905): Fix tamagui error causing these tests to fail.
  describe.skip('with color theme', () => {
    function visitSwapWithColorTheme({ dark }: { dark: boolean }) {
      cy.visit('/swap', {
        onBeforeLoad(win) {
          cy.stub(win, 'matchMedia')
            .withArgs('(prefers-color-scheme: dark)')
            .returns({
              matches: dark,
              addEventListener() {
                /* noop */
              },
              removeEventListener() {
                /* noop */
              },
            })
        },
      })
    }

    it('should properly use dark system theme when auto theme setting is selected', () => {
      visitSwapWithColorTheme({ dark: true })
      cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
      cy.get(getTestSelector(TestID.WalletSettings)).click()
      cy.get(getTestSelector(TestID.ThemeAuto)).click()
      cy.get('[data-testid="wallet-back"]')
        .parent()
        .children()
        .eq(1)
        .should('have.css', 'color', 'rgb(155, 155, 155)')
    })

    it('should properly use light system theme when auto theme setting is selected', () => {
      visitSwapWithColorTheme({ dark: false })
      cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
      cy.get(getTestSelector(TestID.WalletSettings)).click()
      cy.get(getTestSelector(TestID.ThemeAuto)).click()
      cy.get('[data-testid="wallet-back"]')
        .parent()
        .children()
        .eq(1)
        .should('have.css', 'color', 'rgb(125, 125, 125)')
    })
  })

  describe('mobile', () => {
    beforeEach(() => {
      cy.viewport('iphone-6')
      visitWithWalletAutoConnected('/')
    })

    it('should dismiss the wallet bottom sheet when clicking buy crypto', () => {
      cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
      cy.get(getTestSelector(TestID.WalletBuyCrypto)).click()
      cy.get(getTestSelector(TestID.WalletSettings)).should('not.be.visible')
    })

    it('should use a bottom sheet and dismiss when on a mobile screen size', () => {
      cy.get(getTestSelector(TestID.Web3StatusConnected)).click()
      cy.root().click(15, 20)
      cy.get(getTestSelector(TestID.WalletSettings)).should('not.be.visible')
    })
  })

  describe('local currency', () => {
    it('loads local currency from the query param', () => {
      visitWithWalletAutoConnected('/')
      openWalletSettings()
      cy.contains('USD')

      visitWithWalletAutoConnected('/?cur=AUD')
      openWalletSettings()
      cy.contains('AUD')
    })

    it('loads local currency from menu', () => {
      visitWithWalletAutoConnected('/')
      openWalletSettings()
      cy.contains('USD')

      cy.get(getTestSelector(TestID.LocalCurrencySettingsButton)).click()
      cy.get(getTestSelector(TestID.WalletLocalCurrencyItem)).contains('AUD').click({ force: true })
      cy.location('search').should('include', 'cur=AUD')
      cy.contains('AUD')

      cy.get(getTestSelector(TestID.WalletLocalCurrencyItem)).contains('USD').click({ force: true })
      cy.location('search').should('include', 'cur=USD')
      cy.contains('USD')
    })
  })
})
