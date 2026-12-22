import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  installSwitchNetworkE2eHooks,
  visitSwapConnected,
} from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { switchChainProgrammatic } from 'playwright/utils/chainSwitch'
import { stubWalletRequestRejectSwitch } from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('network switching — user rejection', () => {
  installSwitchNetworkE2eHooks()

  test('should not display message on user rejection', async ({ page }) => {
    await visitSwapConnected(page)
    await stubWalletRequestRejectSwitch(page, { code: 4001 })
    await switchChainProgrammatic(page, 'Polygon')
    await expect(page.getByText('Failed to switch networks')).toHaveCount(0)
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()
  })
})
