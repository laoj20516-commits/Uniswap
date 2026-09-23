import { expect, test } from 'playwright/fixtures'
import { Mocks } from 'playwright/mocks/mocks'
import {
  attachConsoleErrorCollector,
  expectNoUniversalImageBareSymbolError,
} from 'playwright/utils/tokenLogoGraphqlE2e'
import { BUY_UI_TIMEOUT_MS, setupBuyFormWithEthereum } from 'pages/Swap/Buy/buyE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Buy Crypto Form — native logo normalization', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('should render a valid ETH logo when FOR returns bare symbol as logoUrl', async ({
    page,
  }) => {
    const consoleErrors = attachConsoleErrorCollector(page)

    await setupBuyFormWithEthereum(page, {
      supportedTokensFile: Mocks.FiatOnRamp.supported_tokens_eth_bare_symbol,
    })

    const tokenButton = page.getByTestId(TestID.ChooseInputToken)
    await expect(tokenButton).toContainText('ETH')

    const tokenLogo = tokenButton.getByTestId(TestID.TokenLogo)
    await expect(tokenLogo).toBeVisible({ timeout: BUY_UI_TIMEOUT_MS })

    const tokenImage = tokenLogo.locator('img')
    await expect(tokenImage).toBeVisible({ timeout: BUY_UI_TIMEOUT_MS })

    const src = await tokenImage.getAttribute('src')
    expect(src).toBeTruthy()
    expect(src?.trim()).not.toBe('ETH')
    expect(src).toMatch(/^(https?:|\/|data:)/)

    expectNoUniversalImageBareSymbolError(consoleErrors)
  })
})
