import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { E2E_UI_MICRO_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  openWalletSettings,
  selectWalletLanguage,
} from 'pages/App/WalletDropdown.e2e.shared'

test.describe('Wallet Dropdown — connected theme / locale', () => {
  test.beforeEach(async ({ page }) => {
    await gotoWithWalletAutoConnected(page, '/')
    await openWalletSettings(page)
  })

  test('should change theme', async ({ page }) => {
    await page.getByTestId(TestID.ThemeLight).click()
    await expect(page.locator('html')).toHaveClass(/t_light/, {
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })

    await page.getByTestId(TestID.ThemeDark).click()
    await expect(page.locator('html')).toHaveClass(/t_dark/, {
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })

    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByTestId(TestID.ThemeAuto).click()
    await expect(page.locator('html')).toHaveClass(/t_dark/, {
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })
  })

  test('should change locale', async ({ page }) => {
    await expect(page.getByText('Uniswap available in: English')).toHaveCount(0)

    await page.getByTestId(TestID.LanguageSettingsButton).click()
    await selectWalletLanguage(page, 'Afrikaans')
    await expect(page).toHaveURL(/lng=af-ZA/)

    // Labels are translated with the active locale (English → Engels in af-ZA).
    await selectWalletLanguage(page, 'Engels')
    await expect(page).toHaveURL(/lng=en-US/)
  })
})
