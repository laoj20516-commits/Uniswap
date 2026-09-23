import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { gotoWithBlockedPathsMeta } from 'playwright/utils/blockedPaths'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { openWalletSettings } from 'pages/App/WalletDropdown.e2e.shared'

test.describe('Wallet Dropdown — blocked buy paths', () => {
  test('should not show buy crypto button in uk', async ({ page }) => {
    await gotoWithBlockedPathsMeta(page, '/', '/,/nfts,/buy')
    await openWalletSettings(page)
    await expect(page.getByTestId(TestID.WalletBuyCrypto)).toHaveCount(0)
  })

  test('should not render buy button when /buy is blocked', async ({ page }) => {
    await gotoWithBlockedPathsMeta(page, '/', '/buy')
    await openWalletSettings(page)
    await expect(page.getByTestId(TestID.WalletBuyCrypto)).toHaveCount(0)
  })
})
