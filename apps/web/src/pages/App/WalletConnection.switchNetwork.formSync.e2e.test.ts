import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  installSwitchNetworkE2eHooks,
  visitSwapConnected,
} from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import {
  getWalletSwitchEthereumChainCallCount,
  switchChainProgrammatic,
  waitForWalletSwitchEthereumChain,
} from 'playwright/utils/chainSwitch'
import { TestID, tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Production: {@link useSyncSwapStateOnWalletChainChange} + {@link resolveSwapStateAfterWalletChainChange}
 * reset same-chain form when tokens are not on the new wallet chain.
 * Cypress parity: `cypress/e2e/wallet-connection/switch-network.test.ts` “switches networks”.
 */
test.describe('network switching — form sync on wallet chain change', () => {
  installSwitchNetworkE2eHooks()

  test('switches networks', async ({ page }) => {
    await visitSwapConnected(page)

    await page.getByTestId(TestID.ChooseOutputToken).click()
    await page.getByTestId(tokenOptionTestId(1, 'USDT')).first().click()
    await expect(page.getByTestId(`${TestID.ChooseOutputToken}-label`)).toHaveText('USDT')

    const switchBaseline = await getWalletSwitchEthereumChainCallCount(page)
    await switchChainProgrammatic(page, 'Polygon')
    await waitForWalletSwitchEthereumChain(page, { baseline: switchBaseline })
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
    await expect(page).toHaveURL(/chain=polygon/i, { timeout: E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS })

    const inputLabel = page.getByTestId(`${TestID.ChooseInputToken}-label`)
    await expect(inputLabel).toHaveText(/POL|MATIC/, { timeout: E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS })
    await expect(page.getByTestId(`${TestID.ChooseOutputToken}-label`)).toHaveText(/Select token/i, {
      timeout: E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS,
    })
  })
})
