import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { E2E_NAV_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { companyMenu, socialMediaLinks, tabs } from 'pages/NavBar.e2e.shared'

const NAV_INTERACTION_TIMEOUT_MS = E2E_NAV_INTERACTION_TIMEOUT_MS

test.describe('Mobile navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 449, height: 900 })
    await page.goto(withEagerlyConnectDisabled('/'), { waitUntil: 'domcontentloaded' })
    await page.getByTestId(TestID.NavCompanyMenu).click()
    await expect(page.getByTestId(TestID.CompanyMenuMobileDrawer)).toBeVisible({
      timeout: NAV_INTERACTION_TIMEOUT_MS,
    })
  })

  for (const tab of tabs) {
    test.describe(`Mobile ${tab.label} tab`, () => {
      test(`displays "${tab.label}" tab and navigates`, async ({ page }) => {
        const drawer = page.getByTestId(TestID.CompanyMenuMobileDrawer)
        await drawer.getByRole('link', { name: tab.label }).click()
        await expect(page).toHaveURL(tab.path)
      })
    })
  }

  test('display settings are visible in mobile menu', async ({ page }) => {
    const drawer = page.getByTestId(TestID.CompanyMenuMobileDrawer)
    await expect(drawer).toBeVisible()
    await page.getByRole('button', { name: 'Display settings' }).click()

    const settings = ['Language', 'Currency']
    for (const label of settings) {
      await expect(page.getByText(label)).toBeVisible()
    }
  })

  test('contains appropriate sections and links', async ({ page }) => {
    const drawer = page.getByTestId(TestID.CompanyMenuMobileDrawer)
    await expect(drawer).toBeVisible()

    for (const section of companyMenu) {
      await drawer.getByText(section.label).click()
      for (const item of section.items) {
        await expect(drawer.locator(`a:has-text("${item.label}")`)).toHaveAttribute(
          'href',
          item.href,
        )
      }
    }
  })

  test('Download Uniswap is visible', async ({ page }) => {
    const drawer = page.getByTestId(TestID.CompanyMenuMobileDrawer)
    await expect(drawer).toBeVisible({ timeout: NAV_INTERACTION_TIMEOUT_MS })
    await expect(drawer.getByTestId(TestID.DownloadUniswapApp)).toBeVisible({
      timeout: NAV_INTERACTION_TIMEOUT_MS,
    })
  })

  test('includes social media links', async ({ page }) => {
    for (const link of socialMediaLinks) {
      await expect(
        page.getByTestId(TestID.CompanyMenuMobileDrawer).locator(`a[href='${link}']`),
      ).toBeVisible()
    }
  })
})
