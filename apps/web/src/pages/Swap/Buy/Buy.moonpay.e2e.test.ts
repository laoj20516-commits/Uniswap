import { expect, test } from 'playwright/fixtures'
import { Mocks } from 'playwright/mocks/mocks'
import {
  BUY_UI_TIMEOUT_MS,
  continueToCheckout,
  setupBuyFormFromMoonPayIpAddress,
} from 'pages/Swap/Buy/buyE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Migrates Cypress `fixtures/moonpay/ip_address_{valid,invalid}.json` onto Playwright Buy E2E.
 *
 * Production Buy no longer calls MoonPay `/v4/ip_address` for gating; it uses FOR GetCountry +
 * SupportedFiatCurrencies (`useMeldFiatCurrencyInfo` → `notAvailableInThisRegion`). Helpers map
 * `isBuyAllowed` onto that contract and still stub moonpay.com ip_address for closed-loop CSP.
 */
test.describe('Buy Crypto Form — MoonPay IP geo fixtures', () => {
  test.describe.configure({ timeout: BUY_UI_TIMEOUT_MS * 6 })

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('ip_address_valid reaches checkout with MoonPay provider', async ({ page }) => {
    const { isBuyAllowed } = await setupBuyFormFromMoonPayIpAddress(
      page,
      Mocks.MoonPay.ip_address_valid,
      { quoteServiceProviderFilter: 'MOONPAY' },
    )
    expect(isBuyAllowed).toBe(true)

    await page.getByTestId(TestID.BuyFormAmountInput).fill('123')
    await continueToCheckout(page)
    await expect(page.getByText('MoonPay').first()).toBeVisible({
      timeout: BUY_UI_TIMEOUT_MS,
    })
  })

  test('ip_address_invalid shows not available in region', async ({ page }) => {
    const { isBuyAllowed } = await setupBuyFormFromMoonPayIpAddress(
      page,
      Mocks.MoonPay.ip_address_invalid,
    )
    expect(isBuyAllowed).toBe(false)

    await expect(page.getByRole('button', { name: 'Not available in your region' })).toBeVisible({
      timeout: BUY_UI_TIMEOUT_MS,
    })
    await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0)
  })
})
