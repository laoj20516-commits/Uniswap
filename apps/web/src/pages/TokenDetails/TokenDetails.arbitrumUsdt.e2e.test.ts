import { expect, test } from 'playwright/fixtures'
import {
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
  TDP_E2E_PROJECT_METADATA_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  ARBITRUM_USDT_TOKENWEB_MOCK_DESCRIPTION,
  gotoArbitrumUsdtTdp,
  stubArbitrumUsdtTokenWeb,
  waitForArbitrumUsdtTokenWebNetwork,
} from 'playwright/utils/tokenDetailsE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Token Details — Arbitrum USDT', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('smoke (backend GraphQL)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await gotoArbitrumUsdtTdp(page)

    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toContainText('USDT', {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    const hasProjectDescription = await page
      .getByTestId(TestID.TokenDescriptionFull)
      .or(page.getByTestId(TestID.TokenDescriptionTruncated))
      .first()
      .isVisible({ timeout: TDP_E2E_PROJECT_METADATA_TIMEOUT_MS })
      .catch(() => false)
    if (hasProjectDescription) {
      await expect(page.getByTestId(TestID.TokenDetailsInfoSection)).toBeVisible({
        timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
      })
    }
  })

  test('with TokenWeb mock', async ({ page, graphql }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await stubArbitrumUsdtTokenWeb(graphql)
    await gotoArbitrumUsdtTdp(page)
    await waitForArbitrumUsdtTokenWebNetwork(graphql)

    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toContainText('USDT', {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.TokenDetailsInfoSection)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(page.getByText(ARBITRUM_USDT_TOKENWEB_MOCK_DESCRIPTION)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })
})
