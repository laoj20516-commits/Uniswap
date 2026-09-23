import type { Page } from '@playwright/test'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { E2E_UI_MICRO_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  SPORE_NEUTRAL1_DARK_RGB,
  SPORE_NEUTRAL1_LIGHT_RGB,
  stubPrefersColorScheme,
  walletSettingsTitleLocator,
} from 'playwright/utils/colorTheme'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { openWalletSettings } from 'pages/App/WalletDropdown.e2e.shared'

async function visitSwapWithColorTheme(page: Page, { dark }: { dark: boolean }): Promise<void> {
  await stubPrefersColorScheme(page, dark)
  await gotoWithWalletAutoConnected(page, '/swap')
}

test.describe('Wallet Dropdown — system color theme', () => {
  test('should properly use dark system theme when auto theme setting is selected', async ({
    page,
  }) => {
    await visitSwapWithColorTheme(page, { dark: true })
    await openWalletSettings(page)
    await page.getByTestId(TestID.ThemeAuto).click()
    await expect(page.locator('html')).toHaveClass(/t_dark/, {
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })
    await expect(walletSettingsTitleLocator(page)).toHaveCSS('color', SPORE_NEUTRAL1_DARK_RGB)
  })

  test('should properly use light system theme when auto theme setting is selected', async ({
    page,
  }) => {
    await visitSwapWithColorTheme(page, { dark: false })
    await openWalletSettings(page)
    await page.getByTestId(TestID.ThemeAuto).click()
    await expect(page.locator('html')).toHaveClass(/t_light/, {
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })
    await expect(walletSettingsTitleLocator(page)).toHaveCSS('color', SPORE_NEUTRAL1_LIGHT_RGB)
  })
})
