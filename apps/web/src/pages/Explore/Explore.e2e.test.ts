import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { expectTokenNotFoundExploreModal } from 'playwright/utils/exploreNotFoundE2e'

test.describe('Explore', () => {
  test('should redirect to explore page when token is not found', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled(`/explore/tokens/ethereum/0x123`), {
      waitUntil: 'domcontentloaded',
    })
    await expectTokenNotFoundExploreModal(page)
  })

  test('should redirect to explore page when pool is not found', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled(`/explore/pools/ethereum/0x123`), {
      waitUntil: 'domcontentloaded',
    })
    await expect(page).toHaveURL(/\/explore\/pools\/?/)
  })
})
