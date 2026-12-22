import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { E2E_IN_APP_REDIRECT_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test('shows bottom bar on token details page at xl breakpoint', async ({ page }) => {
  // Tamagui `media.xl` is `{ maxWidth: 1024 }` — `$xl` styles apply when viewport width <= 1024px.
  await page.setViewportSize({ width: 1024, height: 900 })
  await page.goto(withEagerlyConnectDisabled('/explore/tokens/ethereum/NATIVE'), {
    waitUntil: 'domcontentloaded',
  })
  const bottomBar = page.getByTestId(TestID.TokenDetailsMobileBottomBar)
  await expect(bottomBar).toBeVisible({ timeout: E2E_IN_APP_REDIRECT_TIMEOUT_MS })
  await expect(bottomBar.getByText('Buy')).toBeVisible()
  await expect(bottomBar.getByText('Sell')).toBeVisible()
  await expect(bottomBar.getByText('Send')).toBeVisible()
})
