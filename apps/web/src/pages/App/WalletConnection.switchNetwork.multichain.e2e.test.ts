import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  installSwitchNetworkE2eHooks,
  visitSwapConnected,
} from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { getWalletSwitchEthereumChainCallCount } from 'playwright/utils/chainSwitch'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Multichain token picker must not call wallet_switchEthereumChain
 * (split for parallel workers).
 */
test.describe('network switching — multichain', () => {
  installSwitchNetworkE2eHooks()

  test('does not switchEthereumChain when multichain is enabled', async ({ page }) => {
    const baseline = await getWalletSwitchEthereumChainCallCount(page)
    await visitSwapConnected(page)
    await page.getByTestId(TestID.ChooseInputToken).click()
    await page.getByTestId(TestID.ChainSelector).last().click()
    await page.getByText('Arbitrum').click()

    expect(await getWalletSwitchEthereumChainCallCount(page)).toBe(baseline)
  })
})
