import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  buildFreshUniTokenPriceGraphqlBody,
  UNI_MAINNET,
  writeTokenPriceMockFile,
} from 'playwright/fixtures/tdpChartGraphqlMocks'
import {
  TDP_E2E_CHART_TIMEOUT_MS,
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
  TDP_E2E_PROJECT_METADATA_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { Mocks } from 'playwright/mocks/mocks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { shortenAddress } from 'utilities/src/addresses'

test.describe('Token details (UNI)', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('should have a single h1 tag on smaller screen size', async ({ page, graphql }) => {
    await graphql.intercept('TokenWeb', Mocks.TokenWeb.uni_mainnet, {
      chain: 'ETHEREUM',
      address: UNI_MAINNET,
    })
    await graphql.intercept('TokenPrice', writeTokenPriceMockFile(buildFreshUniTokenPriceGraphqlBody()), {
      chain: 'ETHEREUM',
      address: UNI_MAINNET,
    })

    await page.setViewportSize({ width: 800, height: 600 })
    await page.goto(withEagerlyConnectDisabled(`/explore/tokens/ethereum/${UNI_MAINNET}`), {
      waitUntil: 'domcontentloaded',
    })
    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toHaveCount(1, {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })

  test('UNI token should have all information populated', async ({ page, graphql }) => {
    await graphql.intercept('TokenWeb', Mocks.TokenWeb.uni_mainnet, {
      chain: 'ETHEREUM',
      address: UNI_MAINNET,
    })
    await graphql.intercept('TokenPrice', writeTokenPriceMockFile(buildFreshUniTokenPriceGraphqlBody()), {
      chain: 'ETHEREUM',
      address: UNI_MAINNET,
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(withEagerlyConnectDisabled(`/explore/tokens/ethereum/${UNI_MAINNET}`), {
      waitUntil: 'domcontentloaded',
    })

    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toHaveCount(1, {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await expect(page.locator('#chart-header')).toContainText('$', { timeout: TDP_E2E_CHART_TIMEOUT_MS })
    await expect(page.locator('[data-cy="tdp-Price-chart-container"]')).toBeVisible({
      timeout: TDP_E2E_CHART_TIMEOUT_MS,
    })

    const stats = page.getByTestId(TestID.TokenDetailsStats)
    await expect(stats).toBeVisible({ timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS })
    await expect(stats.locator('[data-cy="tvl"]')).toContainText('$', {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(stats.locator('[data-cy="volume-24h"]')).toContainText('$', {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(stats.locator('[data-cy="fdv"]')).toContainText('$', {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(stats.locator('[data-cy="market-cap"]')).toContainText('$', {
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await expect(page.getByTestId(TestID.TokenDetailsInfoSection)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(page.getByText('UNI is the governance token for Uniswap')).toBeVisible({
      timeout: TDP_E2E_PROJECT_METADATA_TIMEOUT_MS,
    })

    const links = page.getByTestId(TestID.TokenDetailsInfoLinks)
    await expect(page.getByRole('link', { name: /etherscan/i })).toHaveAttribute(
      'href',
      /etherscan\.io\/token\/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984/i,
    )
    await expect(links.getByRole('link', { name: /website/i })).toHaveAttribute('href', /uniswap\.org/i)
    await expect(links.getByRole('link', { name: /twitter/i })).toHaveAttribute('href', /x\.com\/Uniswap/i)

    await expect(links.getByText(shortenAddress(UNI_MAINNET))).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })
})
