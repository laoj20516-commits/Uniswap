import { expect, test } from 'playwright/fixtures'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import {
  FIAT_ON_RAMP_E2E_FORM_TIMEOUT_MS,
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { TestID, swapCurrencyPanelTestId } from 'uniswap/src/test/fixtures/testIDs'
import { waitForLimitOrderMarketPriceQuote } from 'playwright/fixtures/limitMarketPriceQuote'

const LIMIT_UI_TIMEOUT_MS = FIAT_ON_RAMP_E2E_FORM_TIMEOUT_MS
/** Market-price quote fetch (gateway `/api/quote`) — same budget as swap page ready. */
const LIMIT_QUOTE_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS
/** Mainnet USDC — matches limit form URL + backend LIMIT_ORDER reference pair */
const MAINNET_USDC_ADDRESS = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'

const LIMIT_PAGE_URL = withPlaywrightE2eQuery(
  `/limit?inputCurrency=ETH&outputCurrency=${MAINNET_USDC_ADDRESS}`,
)

/** Filled in beforeEach after production LIMIT_ORDER market-price quote loads. */
let loadedMidPrice = ''

test.describe('Limit order form', () => {
  test.describe.configure({ timeout: LIMIT_QUOTE_TIMEOUT_MS + LIMIT_UI_TIMEOUT_MS })

  test.beforeEach(async ({ page }) => {
    // Production closed loop: URA `/api/quote` EXACT_INPUT LIMIT_ORDER — same leg LimitForm
    // uses for native ETH sell (`limitQuoteB` / marketMidPriceStrings.straight).
    const limitQuotePending = waitForLimitOrderMarketPriceQuote(page, {
      timeoutMs: LIMIT_QUOTE_TIMEOUT_MS,
      tradeType: 'EXACT_INPUT',
    })
    await page.goto(LIMIT_PAGE_URL, { waitUntil: 'domcontentloaded' })
    const { body, midPriceFormatted } = await limitQuotePending
    expect(body.quote?.limitPrice).not.toBe('0')
    expect(midPriceFormatted).not.toBe('0')
    loadedMidPrice = midPriceFormatted

    const priceInput = page.locator('.limit-price-input')
    await expect(priceInput).toBeVisible({ timeout: LIMIT_UI_TIMEOUT_MS })
    await expect(priceInput).toHaveValue(loadedMidPrice, { timeout: LIMIT_QUOTE_TIMEOUT_MS })
  })

  test('loads limit tab with limit price panel and submit CTA', async ({ page }) => {
    await expect(page.locator('.limit-price-input')).toHaveValue(loadedMidPrice)
    // With ETH/USDC in the URL the label is `limits.price.input.label`, not `limits.price.label`.
    await expect(page.getByText(/when 1.*is worth|当 1 个/i)).toBeVisible({
      timeout: LIMIT_UI_TIMEOUT_MS,
    })
    await expect(
      page.getByRole('button', {
        name: /connect wallet|连接钱包|confirm|确认|select supported tokens|选择支持的代币/i,
      }).first(),
    ).toBeVisible({ timeout: LIMIT_UI_TIMEOUT_MS })
  })

  test('applies market midPriceFormatted to the limit price input', async ({ page }) => {
    const priceInput = page.locator('.limit-price-input')
    await expect(priceInput).toHaveValue(loadedMidPrice, { timeout: LIMIT_UI_TIMEOUT_MS })
    await expect(priceInput).not.toHaveValue('0')
    await expect(priceInput).not.toHaveValue('0.000000')
  })

  test('market preset is available after reference price loads', async ({ page }) => {
    const priceInput = page.locator('.limit-price-input')
    await expect(priceInput).toHaveValue(loadedMidPrice, { timeout: LIMIT_UI_TIMEOUT_MS })

    await page.getByText(/^market$|^市场$/i).click()
    await expect(priceInput).toHaveValue(loadedMidPrice)
  })

  test('shows sell and buy currency selectors for ETH and USDC', async ({ page }) => {
    await expect(page.getByTestId(TestID.SwitchCurrenciesButton)).toBeVisible({
      timeout: LIMIT_UI_TIMEOUT_MS,
    })
    await expect(page.getByTestId(swapCurrencyPanelTestId(1, 'ETH'))).toBeVisible()
    await expect(page.getByTestId(swapCurrencyPanelTestId(1, 'USDC'))).toBeVisible()
  })
})
