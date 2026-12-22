import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  TDP_E2E_CHART_TIMEOUT_MS,
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  buildStaleUsdcTokenPriceGraphqlBody,
  USDC_MAINNET,
  writeTokenPriceMockFile,
} from 'playwright/fixtures/tdpChartGraphqlMocks'
import { Mocks } from 'playwright/mocks/mocks'
import {
  chartPlotAreaLocator,
  chartStaleBannerLocator,
} from 'playwright/selectors/chartShell'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Token Details chart stale UI (WEB-3739)', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('should show stale banner when TokenPrice OHLC is older than freshness threshold', async ({
    page,
    graphql,
  }) => {
    await graphql.intercept('TokenWeb', Mocks.TokenWeb.usdc_mainnet, {
      chain: 'ETHEREUM',
      address: USDC_MAINNET,
    })
    await graphql.intercept('TokenPrice', writeTokenPriceMockFile(buildStaleUsdcTokenPriceGraphqlBody()), {
      chain: 'ETHEREUM',
      address: USDC_MAINNET,
    })

    const tokenPriceResponse = graphql.waitForResponse('TokenPrice')
    await page.goto(
      withEagerlyConnectDisabled(`/explore/tokens/ethereum/${USDC_MAINNET}`),
      { waitUntil: 'domcontentloaded' },
    )
    // Shell must mount before chart TokenPrice is scheduled under warm-stack load.
    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await tokenPriceResponse

    await expect(chartPlotAreaLocator(page)).toBeVisible({ timeout: TDP_E2E_CHART_TIMEOUT_MS })
    await expect(chartStaleBannerLocator(page)).toBeVisible({ timeout: TDP_E2E_CHART_TIMEOUT_MS })
    await expect(chartStaleBannerLocator(page)).toHaveText(/Data may be outdated/i, {
      timeout: TDP_E2E_CHART_TIMEOUT_MS,
    })
  })
})
