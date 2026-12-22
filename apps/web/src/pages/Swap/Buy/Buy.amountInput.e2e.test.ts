import { test } from 'playwright/fixtures'
import { BUY_UI_TIMEOUT_MS, continueToCheckout, setupBuyFormWithEthereum } from 'pages/Swap/Buy/buyE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Buy Crypto Form — amount input', () => {
  test.describe.configure({ timeout: BUY_UI_TIMEOUT_MS * 6 })

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test.beforeEach(async ({ page }) => {
    await setupBuyFormWithEthereum(page)
  })

  test('types custom amount and reaches checkout', async ({ page }) => {
    const amount = page.getByTestId(TestID.BuyFormAmountInput)
    await amount.click()
    await amount.fill('')
    await amount.pressSequentially('123', { delay: 20 })
    await amount.blur()
    await continueToCheckout(page)
  })
})
