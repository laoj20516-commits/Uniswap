import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  TDP_E2E_CHART_TIMEOUT_MS,
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { Mocks } from 'playwright/mocks/mocks'

test.describe('Token Details — warning / low volume', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('token with warning and low trading volume should have all information populated', async ({
    page,
    graphql,
  }) => {
    await graphql.intercept('TokenWeb', Mocks.TokenWeb.token_warning, {
      chain: 'ETHEREUM',
      address: '0x1eFBB78C8b917f67986BcE54cE575069c0143681',
    })
    await graphql.intercept('Token', Mocks.Token.token_warning, {
      chain: 'ETHEREUM',
      address: '0x1eFBB78C8b917f67986BcE54cE575069c0143681',
    })
    await graphql.intercept('TokenProjects', Mocks.TokenProjects.token_spam, {
      contracts: [
        {
          chain: 'ETHEREUM',
          address: '0x1eFBB78C8b917f67986BcE54cE575069c0143681',
        },
      ],
    })
    await graphql.intercept('TokenPrice', Mocks.TokenPrice.token_warning_empty, {
      chain: 'ETHEREUM',
      address: '0x1eFBB78C8b917f67986BcE54cE575069c0143681',
      duration: 'DAY',
      fallback: false,
    })
    await page.goto(
      withEagerlyConnectDisabled(
        '/explore/tokens/ethereum/0x1eFBB78C8b917f67986BcE54cE575069c0143681',
      ),
      { waitUntil: 'domcontentloaded' },
    )

    await expect(page.getByText('test token')).toBeVisible({ timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS })
    await expect(page.locator('[data-cy="chart-error-view"]')).toBeVisible({
      timeout: TDP_E2E_CHART_TIMEOUT_MS,
    })
    await expect(page.getByText(/No price history is available for this token/i)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(page.getByText('No stats available')).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(page.getByText('No token information available')).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })
})
