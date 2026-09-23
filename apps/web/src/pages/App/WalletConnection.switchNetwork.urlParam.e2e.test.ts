import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { installSwitchNetworkE2eHooks } from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { waitForWalletSwitchEthereumChainMinCount } from 'playwright/utils/chainSwitch'
import {
  expectWalletAutoConnected,
  gotoSwapPage,
} from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('network switching — URL chain param', () => {
  installSwitchNetworkE2eHooks()

  test('should switch network from URL param', async ({ page }) => {
    await gotoSwapPage(page, '/swap?chain=optimism')
    await expectWalletAutoConnected(page)
    await waitForWalletSwitchEthereumChainMinCount(page, 1)
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
  })
})
