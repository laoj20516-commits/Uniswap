import { test } from 'playwright/fixtures'
import { continueToCheckout, setupBuyFormWithEthereum } from 'pages/Swap/Buy/buyE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Buy Crypto Form — country picker', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test.beforeEach(async ({ page }) => {
    await setupBuyFormWithEthereum(page)
  })

  test('changes country and reaches checkout', async ({ page }) => {
    await page.getByTestId(TestID.FiatOnRampCountryPicker).click()
    await page.getByText('Argentina').click()
    await page.getByTestId(TestID.BuyFormAmountInput).fill('123')
    await continueToCheckout(page)
  })
})
