import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  installSwitchNetworkE2eHooks,
  visitSwapConnected,
} from 'pages/App/WalletConnection.switchNetwork.e2e.shared'
import { switchChainProgrammatic } from 'playwright/utils/chainSwitch'
import { stubWalletRequestRejectSwitch } from 'playwright/utils/walletProviderStub'

test.describe('network switching — unknown error', () => {
  installSwitchNetworkE2eHooks()

  test('should display message on unknown error', async ({ page }) => {
    await visitSwapConnected(page)
    await stubWalletRequestRejectSwitch(page, { message: 'Unknown error' })
    await switchChainProgrammatic(page, 'Polygon')
    await expect(
      page.locator('[data-in="ChainSwitchErrorCallout"]').getByText('Failed to switch networks'),
    ).toBeVisible({ timeout: EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS })
  })
})
