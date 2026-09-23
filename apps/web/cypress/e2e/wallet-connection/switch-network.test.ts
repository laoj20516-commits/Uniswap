import { getTestSelector, getTokenOptionSelector, resetHardhatChain, stubEthereumRequest, switchChainProgrammatic, TestID } from '../../utils'

/**
 * WEB-4923: Chain switches use {@link switchChainProgrammatic}
 * (`window.ethereum.request({ method: 'wallet_switchEthereumChain' })`) so tests do not depend on the
 * chain selector UI. Resets use the same EIP-1193 path via {@link resetHardhatChain}.
 *
 * Stubs use {@link stubEthereumRequest} (`.as` before `.callsFake`) so Cypress typings match runtime.
 *
 * @deprecated Migrated to Playwright (one concern per file for `reportSlowTests` / parallel workers):
 * `src/pages/App/WalletConnection.switchNetwork*.e2e.test.ts`
 * (+ `WalletConnection.switchNetwork.e2e.shared.ts`).
 * Historical issue: {@link visitSwapConnected} only `cy.visit('/swap')` and assumed Hardhat
 * auto-connect. Playwright now uses `gotoSwapWithManualMockConnect` (Connect → mock wallet).
 */

function visitSwapConnected() {
  cy.visit('/swap')
  cy.get(getTestSelector(TestID.Web3StatusConnected))
}

function rejectsNetworkSwitchWith(rejection: unknown) {
  cy.window().then((win) => {
    stubEthereumRequest(win.ethereum, 'walletSwitchRequest', (args, orig) => {
      if (args.method === 'wallet_switchEthereumChain') {
        return Promise.reject(rejection)
      }
      return orig(args)
    })
  })

  switchChainProgrammatic('Polygon')

  cy.get('@walletSwitchRequest').should('have.been.called')
  cy.get(getTestSelector(TestID.Web3StatusConnected))
}

describe.skip('network switching (migrated → WalletConnection.switchNetwork*.e2e.test.ts)', () => {
  afterEach(resetHardhatChain)

  it('should not display message on user rejection', () => {
    visitSwapConnected()
    const USER_REJECTION = { code: 4001 }
    rejectsNetworkSwitchWith(USER_REJECTION)
    cy.contains('Failed to switch networks').should('not.exist')
  })

  it('should display message on unknown error', () => {
    visitSwapConnected()
    rejectsNetworkSwitchWith(new Error('Unknown error'))
    cy.contains('Failed to switch networks').should('be.visible')
  })

  it('should add missing chain', () => {
    visitSwapConnected()
    const CHAIN_NOT_ADDED = { code: 4902 }

    cy.window().then((win) => {
      let added = false
      stubEthereumRequest(win.ethereum, 'walletRequest', (args, orig) => {
        if (args.method === 'wallet_switchEthereumChain') {
          return added ? Promise.resolve(null) : Promise.reject(CHAIN_NOT_ADDED)
        }
        if (args.method === 'wallet_addEthereumChain') {
          added = true
          return Promise.resolve(null)
        }
        return orig(args)
      })
    })

    switchChainProgrammatic('Polygon')

    cy.get('@walletRequest').should('have.been.calledWithMatch', { method: 'wallet_switchEthereumChain' })
    cy.get('@walletRequest').should('have.been.calledWithMatch', { method: 'wallet_addEthereumChain' })
  })

  it('should not disconnect while switching', () => {
    visitSwapConnected()
    cy.window().then((win) => {
      stubEthereumRequest(win.ethereum, (args, orig) => {
        if (args.method === 'wallet_switchEthereumChain') {
          return new Promise(() => {
            /* intentionally never resolves */
          })
        }
        return orig(args)
      })
    })

    switchChainProgrammatic('Polygon')

    cy.get(getTestSelector(TestID.Web3StatusConnected)).should('be.visible')
  })

  it('switches networks', () => {
    visitSwapConnected()

    cy.get('#swap-currency-output .open-currency-select-button').click()
    cy.get(getTokenOptionSelector(1, 'USDT')).click()

    cy.get('#swap-currency-input .token-amount-input').clear().type('1')
    cy.get('#swap-currency-output .token-amount-input').should('not.equal', '')

    switchChainProgrammatic('Polygon')

    cy.wait('@wallet_switchEthereumChain')
    cy.get(getTestSelector(TestID.Web3StatusConnected))
    cy.url().should('contain', 'chain=polygon')

    cy.get('#swap-currency-input .token-amount-input').should('have.value', '')
    cy.get('#swap-currency-input .token-symbol-container')
      .invoke('text')
      .should((text: string) => {
        expect(text.includes('MATIC') || text.includes('POL')).to.equal(true)
      })
    cy.get('#swap-currency-output .token-amount-input').should('not.have.value')
    cy.get('#swap-currency-output .token-symbol-container').should('contain.text', 'Select token')
  })

  describe('from URL param', () => {
    it('should switch network from URL param', () => {
      cy.visit('/swap?chain=optimism')
      cy.wait('@wallet_switchEthereumChain')
      cy.get(getTestSelector(TestID.Web3StatusConnected))
    })

    it('should switch network with inputCurrency from URL param', () => {
      cy.visit('/swap?chain=optimism&outputCurrency=0x0b2c639c533813f4aa9d7837caf62653d097ff85')
      cy.wait('@wallet_switchEthereumChain')
      cy.get(getTestSelector(TestID.Web3StatusConnected))
      cy.get('#swap-currency-output .token-symbol-container').should('contain.text', 'USDC')
    })

    it('should not switch network with no chain in param', () => {
      let walletSwitchRpcCount = 0
      cy.intercept({ method: 'POST', url: /:8545/ }, (req) => {
        const body = req.body as { method?: string }
        if (body?.method === 'wallet_switchEthereumChain') {
          walletSwitchRpcCount += 1
        }
        req.continue()
      })
      cy.visit('/swap?outputCurrency=0x2260fac5e5542a773aa44fbcfedf7c193bc2c599')
      cy.wrap(null).then(() => {
        expect(walletSwitchRpcCount).to.eq(0)
      })
      cy.hardhat().then((hardhat) => {
        cy.wrap(hardhat.provider.network.chainId).should('eq', 1)
      })
      cy.get(getTestSelector(TestID.Web3StatusConnected))
      cy.get('#swap-currency-output .token-symbol-container').should('contain.text', 'WBTC')
    })

    it('should be able to switch network after loading from URL param', () => {
      cy.visit('/swap?chain=optimism&outputCurrency=0x0b2c639c533813f4aa9d7837caf62653d097ff85')
      cy.wait('@wallet_switchEthereumChain')
      cy.get(getTestSelector(TestID.Web3StatusConnected))
      cy.get('#swap-currency-output .token-symbol-container').should('contain.text', 'USDC')

      switchChainProgrammatic('Ethereum')
      cy.wait('@wallet_switchEthereumChain')
      cy.url().should('not.contain', 'chain=optimism')
      cy.url().should('not.contain', 'outputCurrency=0xff970a61a04b1ca14834a43f5de4533ebddb5cc8')
    })
  })

  describe('multichain', () => {
    it('does not switchEthereumChain when multichain is enabled', () => {
      cy.hardhat().then((hardhat) => {
        const sendSpy = cy.spy(hardhat.provider, 'send')
        cy.visit('/swap')
        cy.get(getTestSelector(TestID.Web3StatusConnected))
        cy.get('#swap-currency-input .open-currency-select-button').click()
        cy.get(getTestSelector(TestID.ChainSelector)).last().click()
        cy.contains('Arbitrum').click()
        cy.wrap(sendSpy).should('not.be.calledWith', 'wallet_switchEthereumChain')
        cy.wrap(hardhat.provider.network.chainId).should('eq', 1)
      })
    })
  })
})
