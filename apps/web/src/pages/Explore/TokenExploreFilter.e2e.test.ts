import { expect, test } from 'playwright/fixtures'
import {
  BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS,
  SMOKE_E2E_POST_SHELL_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { gotoExploreTokens, openExploreTokensSearch } from 'playwright/utils/exploreTokensE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

test.describe('Token explore filter', () => {
  test.describe.configure({ timeout: BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS })

  test('should filter correctly by dai search term', async ({ page }) => {
    // Cypress visits multichain `/explore/tokens` (not `/explore/tokens/ethereum`).
    await gotoExploreTokens(page)

    const tokenNames = page.getByTestId(TestID.TokenName)
    await expect(tokenNames.first()).toBeVisible({ timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS })

    const search = await openExploreTokensSearch(page)
    await search.fill('dai')
    await search.press('Enter')

    await expect(tokenNames.first()).toContainText(/dai/i, { timeout: SMOKE_E2E_POST_SHELL_TIMEOUT_MS })

    const filteredNames = await tokenNames.allTextContents()
    expect(filteredNames.length).toBeGreaterThan(0)
    expect(filteredNames.every((name) => name.toLowerCase().includes('dai'))).toBe(true)
  })
})
