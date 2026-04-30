import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { Mocks } from 'playwright/mocks/mocks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const BUY_UI_TIMEOUT_MS = 20_000

test.describe('Buy Crypto Form', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test.beforeEach(async ({ page }) => {
    const mockRoutes = [
      { pattern: '**/fiat-on-ramp/get-country', file: Mocks.FiatOnRamp.get_country },
      {
        pattern: '**/fiat-on-ramp/supported-fiat-currencies*',
        file: Mocks.FiatOnRamp.supported_fiat_currencies,
      },
      {
        pattern: '**/fiat-on-ramp/supported-countries*',
        file: Mocks.FiatOnRamp.supported_countries,
      },
      { pattern: '**/fiat-on-ramp/supported-tokens*', file: Mocks.FiatOnRamp.supported_tokens },
      { pattern: '**/fiat-on-ramp/quote*', file: Mocks.FiatOnRamp.quotes },
    ]

    for (const { pattern, file } of mockRoutes) {
      await page.route(pattern, async (route) => {
        await route.fulfill({ path: file })
      })
    }

    await page.goto(withEagerlyConnectDisabled('/buy'), { waitUntil: 'domcontentloaded' })

    await page.getByTestId(TestID.ChooseInputToken).click()
    const list = page.getByTestId(TestID.ForCurrencyListWrapper)
    await list.getByText('Ethereum', { exact: true }).first().click({ timeout: BUY_UI_TIMEOUT_MS })
  })

  test('quick amount select', async ({ page }) => {
    await page.getByText('$100', { exact: true }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Checkout with')).toBeVisible()
  })

  test('user input amount', async ({ page }) => {
    await page.getByTestId(TestID.BuyFormAmountInput).click()
    await page.getByTestId(TestID.BuyFormAmountInput).fill('123')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Checkout with')).toBeVisible()
  })

  test('change input token', async ({ page }) => {
    await page.getByTestId(TestID.ChooseInputToken).click()
    await page
      .getByTestId(TestID.ForCurrencyListWrapper)
      .getByText('DAI', { exact: true })
      .first()
      .click({ timeout: BUY_UI_TIMEOUT_MS })
    await page.getByTestId(TestID.BuyFormAmountInput).fill('123')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Checkout with')).toBeVisible()
  })

  test('change country', async ({ page }) => {
    await page.getByTestId(TestID.FiatOnRampCountryPicker).click()
    await page.getByText('Argentina').click()
    await page.getByTestId(TestID.BuyFormAmountInput).fill('123')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Checkout with')).toBeVisible()
  })
})
