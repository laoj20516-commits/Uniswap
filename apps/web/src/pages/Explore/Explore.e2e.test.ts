import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'

test.describe('Explore', () => {
  test('should redirect to explore page when token is not found', async ({ page }) => {
    // Client redirect can abort a long-lived navigation; commit + wait for final URL.
    await page.goto(withEagerlyConnectDisabled(`/explore/tokens/ethereum/0x123`), {
      waitUntil: 'commit',
    })
    await expect(page).toHaveURL(/\/explore\?type=tokens&result=not-found/, { timeout: 25_000 })
  })

  test('should redirect to explore page when pool is not found', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled(`/explore/pools/ethereum/0x123`), {
      waitUntil: 'domcontentloaded',
    })
    await expect(page).toHaveURL(/\/explore\/pools\/?/)
  })
})
