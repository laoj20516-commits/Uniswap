import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  localCurrencyInSettings,
  openWalletSettings,
} from 'pages/App/WalletDropdown.e2e.shared'

test.describe('Wallet Dropdown — local currency', () => {
  test('loads local currency from the query param', async ({ page }) => {
    // Cypress parity: one connect visit with `?cur=AUD`. Landing → `/swap` must keep `cur`
    // (and FiatCurrencyProvider persists it to Redux if search is later cleared).
    await gotoWithWalletAutoConnected(page, '/?cur=AUD')
    await openWalletSettings(page)
    await expect(localCurrencyInSettings(page, 'AUD')).toBeVisible()
  })

  test('loads local currency from menu', async ({ page }) => {
    await gotoWithWalletAutoConnected(page, '/')
    await openWalletSettings(page)
    await expect(localCurrencyInSettings(page, 'USD')).toBeVisible()

    await page.getByTestId(TestID.LocalCurrencySettingsButton).click()
    await page
      .getByTestId(TestID.WalletLocalCurrencyItem)
      .getByText('AUD', { exact: true })
      .click({ force: true })
    await expect(page).toHaveURL(/cur=AUD/)
    await expect(
      page.getByTestId(TestID.WalletLocalCurrencyItem).getByText('AUD', { exact: true }),
    ).toBeVisible()

    await page
      .getByTestId(TestID.WalletLocalCurrencyItem)
      .getByText('USD', { exact: true })
      .click({ force: true })
    await expect(page).toHaveURL(/cur=USD/)
    await expect(
      page.getByTestId(TestID.WalletLocalCurrencyItem).getByText('USD', { exact: true }),
    ).toBeVisible()
  })
})
