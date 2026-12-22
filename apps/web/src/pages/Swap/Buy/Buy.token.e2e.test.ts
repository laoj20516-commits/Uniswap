import { test } from 'playwright/fixtures'
import {
  BUY_UI_TIMEOUT_MS,
  continueToCheckout,
  setupBuyFormWithEthereum,
} from 'pages/Swap/Buy/buyE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Buy Crypto Form — token picker', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test.beforeEach(async ({ page }) => {
    await setupBuyFormWithEthereum(page)
  })

  test('changes input token and reaches checkout', async ({ page }) => {
    await page.getByTestId(TestID.ChooseInputToken).click()
    await page
      .getByTestId(TestID.ForCurrencyListWrapper)
      .getByText('DAI', { exact: true })
      .first()
      .click({ timeout: BUY_UI_TIMEOUT_MS })
    await page.getByTestId(TestID.BuyFormAmountInput).fill('123')
    await continueToCheckout(page)
  })
})
