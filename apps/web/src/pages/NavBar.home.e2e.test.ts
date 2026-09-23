import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Navigation — home', () => {
  test('clicking nav icon redirects to home page', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/swap'), { waitUntil: 'domcontentloaded' })
    await page.getByTestId(TestID.NavUniswapLogo).click()
    await expect(page).toHaveURL(/\/\?intro=true/)
  })
})
