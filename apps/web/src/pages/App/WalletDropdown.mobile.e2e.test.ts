import type { Page } from '@playwright/test'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  E2E_IN_APP_REDIRECT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

function accountDrawerContent(page: Page) {
  return page.getByTestId(TestID.AccountDrawer).first()
}

function walletBuyCryptoInDrawer(page: Page) {
  const drawer = accountDrawerContent(page)
  return drawer
    .getByTestId(TestID.WalletBuyCrypto)
    .or(drawer.getByText('Buy crypto'))
    .or(drawer.getByText('Buy', { exact: true }))
}

async function expectMobileAccountDrawerClosed(page: Page): Promise<void> {
  await expect(accountDrawerContent(page)).toHaveAttribute('data-state', 'closed', {
    timeout: EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  })
}

async function dismissMobileAccountDrawer(page: Page): Promise<void> {
  await page.getByTestId(TestID.AccountDrawerOverlay).click({ position: { x: 15, y: 20 } })
}

test.describe('Wallet Dropdown mobile', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await gotoWithWalletAutoConnected(page, '/')
  })

  test('should dismiss the wallet bottom sheet when clicking buy crypto', async ({ page }) => {
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await expect(accountDrawerContent(page)).toBeVisible()
    const buyCrypto = walletBuyCryptoInDrawer(page)
    await expect(buyCrypto.first()).toBeVisible({ timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS })
    await buyCrypto.first().click()
    await expect(page).toHaveURL(/\/buy/, { timeout: E2E_IN_APP_REDIRECT_TIMEOUT_MS })
    await expectMobileAccountDrawerClosed(page)
  })

  test('should use a bottom sheet and dismiss when on a mobile screen size', async ({ page }) => {
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await expect(page.getByTestId(TestID.WalletSettings)).toBeVisible()
    await dismissMobileAccountDrawer(page)
    await expectMobileAccountDrawerClosed(page)
  })
})
