import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { E2E_NAV_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { companyMenu, socialMediaLinks } from 'pages/NavBar.e2e.shared'

const NAV_INTERACTION_TIMEOUT_MS = E2E_NAV_INTERACTION_TIMEOUT_MS

test.describe('Navigation — Company menu', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/'), { waitUntil: 'domcontentloaded' })
  })

  test('contains appropriate sections and links', async ({ page }) => {
    await page.getByTestId(TestID.NavCompanyMenu).hover({ timeout: NAV_INTERACTION_TIMEOUT_MS })
    await expect(page.getByTestId(TestID.NavCompanyDropdown).first()).toBeVisible()

    for (const section of companyMenu) {
      await expect(page.getByTestId(TestID.NavCompanyDropdown).getByText(section.label)).toBeVisible()
      for (const item of section.items) {
        await expect(
          page.getByTestId(TestID.NavCompanyDropdown).locator(`a:has-text("${item.label}")`),
        ).toHaveAttribute('href', item.href)
      }
    }
  })

  test('Download Uniswap opens the app modal', async ({ page }) => {
    await page.getByTestId(TestID.NavCompanyMenu).hover({ timeout: NAV_INTERACTION_TIMEOUT_MS })
    await expect(page.getByTestId(TestID.NavCompanyDropdown).first()).toBeVisible({
      timeout: NAV_INTERACTION_TIMEOUT_MS,
    })
    const downloadBtn = page.getByTestId(TestID.DownloadUniswapApp)
    await expect(downloadBtn).toBeVisible({ timeout: NAV_INTERACTION_TIMEOUT_MS })
    await downloadBtn.click({ timeout: NAV_INTERACTION_TIMEOUT_MS, force: true })
    await expect(page.getByTestId(TestID.DownloadUniswapModal)).toBeVisible({
      timeout: NAV_INTERACTION_TIMEOUT_MS,
    })
  })

  test('includes social media links', async ({ page }) => {
    await page.getByTestId(TestID.NavCompanyMenu).hover({ timeout: NAV_INTERACTION_TIMEOUT_MS })
    for (const link of socialMediaLinks) {
      await expect(
        page.getByTestId(TestID.NavCompanyDropdown).locator(`a[href='${link}']`),
      ).toBeVisible()
    }
  })
})
