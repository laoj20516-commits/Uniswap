import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  installSwitchNetworkE2eHooks,
  visitSwapConnected,
} from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { switchChainProgrammaticWithoutAwait } from 'playwright/utils/chainSwitch'
import { stubWalletRequestHangSwitch } from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('network switching — in-flight hang', () => {
  installSwitchNetworkE2eHooks()

  test('should not disconnect while switching', async ({ page }) => {
    await visitSwapConnected(page)
    await stubWalletRequestHangSwitch(page)
    await switchChainProgrammaticWithoutAwait(page, 'Polygon')
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
  })
})
