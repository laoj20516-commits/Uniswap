import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { installSwitchNetworkE2eHooks } from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { waitForWalletSwitchEthereumChainMinCount } from 'playwright/utils/chainSwitch'
import {
  expectWalletAutoConnected,
  gotoSwapPage,
} from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('network switching — URL chain + currency', () => {
  installSwitchNetworkE2eHooks()

  test('should switch network with inputCurrency from URL param', async ({ page }) => {
    await gotoSwapPage(
      page,
      '/swap?chain=optimism&outputCurrency=0x0b2c639c533813f4aa9d7837caf62653d097ff85',
    )
    await expectWalletAutoConnected(page)
    await waitForWalletSwitchEthereumChainMinCount(page, 1)
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
    await expect(page.getByTestId(`${TestID.ChooseOutputToken}-label`)).toHaveText('USDC')
  })
})
