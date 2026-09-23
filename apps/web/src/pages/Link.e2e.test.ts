import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'

/** Migrated from cypress/e2e/link.test.ts — Pool nav lands on positions. */
test.describe('Link', () => {
  test('should update route when clicking Pool in nav', async ({ page }) => {
    await page.setViewportSize({ width: 2000, height: 1600 })
    await page.goto(withEagerlyConnectDisabled('/swap'), { waitUntil: 'domcontentloaded' })
    await page.getByRole('link', { name: 'Pool' }).first().click()
    await expect(page).toHaveURL(/\/positions/)
  })
})
