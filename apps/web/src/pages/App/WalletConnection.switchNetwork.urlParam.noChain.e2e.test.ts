import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { installSwitchNetworkE2eHooks } from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { getWalletSwitchEthereumChainCallCount } from 'playwright/utils/chainSwitch'
import {
  expectWalletAutoConnected,
  gotoSwapPage,
} from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('network switching — URL without chain', () => {
  installSwitchNetworkE2eHooks()

  test('should not switch network with no chain in param', async ({ page }) => {
    const baseline = await getWalletSwitchEthereumChainCallCount(page)
    await gotoSwapPage(page, '/swap?outputCurrency=0x2260fac5e5542a773aa44fbcfedf7c193bc2c599')
    await expectWalletAutoConnected(page)
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
    await expect(page.getByTestId(`${TestID.ChooseOutputToken}-label`)).toHaveText('WBTC')
    expect(await getWalletSwitchEthereumChainCallCount(page)).toBe(baseline)
  })
})
