import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { E2E_NAV_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { tabs } from 'pages/NavBar.e2e.shared'

const NAV_INTERACTION_TIMEOUT_MS = E2E_NAV_INTERACTION_TIMEOUT_MS
const tab = tabs.find((t) => t.label === 'Explore')!

test.describe('Navigation — Explore tab', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/'), { waitUntil: 'domcontentloaded' })
  })

  test('displays "Explore" tab and navigates', async ({ page }) => {
    await page.getByTestId(`${tab.label}-tab`).locator('a').click()
    await expect(page).toHaveURL(tab.path)
  })

  test('expands tab with appropriate dropdown links', async ({ page }) => {
    await page
      .getByTestId(`${tab.label}-tab`)
      .locator('a')
      .hover({ timeout: NAV_INTERACTION_TIMEOUT_MS })
    await expect(page.getByTestId(`${tab.label}-menu`).first()).toBeVisible()

    for (const item of tab.dropdown) {
      await page
        .getByTestId(`${tab.label}-tab`)
        .locator('a')
        .hover({ timeout: NAV_INTERACTION_TIMEOUT_MS })
      await page
        .getByTestId(`${tab.label}-menu`)
        .first()
        .getByRole('link', { name: item.label })
        .click({ timeout: NAV_INTERACTION_TIMEOUT_MS, force: true })
      await expect(page).toHaveURL(item.path)
    }
  })
})
