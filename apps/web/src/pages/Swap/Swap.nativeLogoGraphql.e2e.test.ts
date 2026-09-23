import { expect, test } from 'playwright/fixtures'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { withEagerlyConnectDisabled, withPlaywrightE2eLocale } from 'playwright/fixtures/e2eQuery'
import {
  assertNormalizedNativeEthLogo,
  attachConsoleErrorCollector,
  expectNoUniversalImageBareSymbolError,
  stubNativeEthBareSymbolLogoGraphql,
} from 'playwright/utils/tokenLogoGraphqlE2e'
import { USDT } from 'uniswap/src/constants/tokens'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Swap — native ETH logo (GraphQL)', () => {
  test('should normalize bare symbol logoUrl from Token / TokenProjects GraphQL', async ({
    page,
    graphql,
  }) => {
    const consoleErrors = attachConsoleErrorCollector(page)

    await stubNativeEthBareSymbolLogoGraphql(graphql)
    await page.goto(
      withEagerlyConnectDisabled(
        withPlaywrightE2eLocale(`/swap?inputCurrency=ETH&outputCurrency=${USDT.address}`),
      ),
      { waitUntil: 'domcontentloaded' },
    )

    const inputToken = page.getByTestId(TestID.ChooseInputToken)
    await expect(inputToken).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
    await expect(inputToken).toContainText('ETH')

    await assertNormalizedNativeEthLogo(inputToken, {
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    expectNoUniversalImageBareSymbolError(consoleErrors)
  })
})
