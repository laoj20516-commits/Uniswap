import { test } from 'playwright/fixtures'
import { continueToCheckout, setupBuyFormWithEthereum } from 'pages/Swap/Buy/buyE2e'

test.describe('Buy Crypto Form — quick amount', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test.beforeEach(async ({ page }) => {
    await setupBuyFormWithEthereum(page)
  })

  test('selects preset amount and reaches checkout', async ({ page }) => {
    await page.getByText('$100', { exact: true }).click()
    await continueToCheckout(page)
  })
})
