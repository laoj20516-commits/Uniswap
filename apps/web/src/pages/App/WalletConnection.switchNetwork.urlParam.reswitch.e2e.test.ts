import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { installSwitchNetworkE2eHooks } from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import {
  switchChainViaWalletProvider,
  waitForWalletSwitchEthereumChainMinCount,
} from 'playwright/utils/chainSwitch'
import {
  expectWalletAutoConnected,
  gotoSwapPage,
} from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('network switching — URL then reswitch', () => {
  installSwitchNetworkE2eHooks()

  test('should be able to switch network after loading from URL param', async ({ page }) => {
    await gotoSwapPage(
      page,
      '/swap?chain=optimism&outputCurrency=0x0b2c639c533813f4aa9d7837caf62653d097ff85',
    )
    await expectWalletAutoConnected(page)
    await waitForWalletSwitchEthereumChainMinCount(page, 1)
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
    await expect(page.getByTestId(`${TestID.ChooseOutputToken}-label`)).toHaveText('USDC')

    await switchChainViaWalletProvider(page, 'Ethereum')
    await page.waitForFunction(() => window.__pwMockWalletChainIdHex === '0x1', undefined, {
      timeout: E2E_WALLET_CHAIN_SWITCH_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
  })
})
