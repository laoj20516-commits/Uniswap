import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  expectWalletDisconnected,
  gotoSwapWithManualMockConnect,
} from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Wallet Dropdown — disconnected', () => {
  test('wallet settings should not be accessible', async ({ page }) => {
    await gotoSwapWithManualMockConnect(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()
    const disconnect = page.getByTestId(TestID.WalletDisconnect)
    await disconnect.scrollIntoViewIfNeeded()
    await disconnect.click({ force: true })
    await expect(disconnect).toContainText('Disconnect')
    await disconnect.scrollIntoViewIfNeeded()
    await disconnect.click({ force: true })

    await expectWalletDisconnected(page)
    await expect(page.getByTestId(TestID.WalletSettings)).toHaveCount(0)
  })
})
