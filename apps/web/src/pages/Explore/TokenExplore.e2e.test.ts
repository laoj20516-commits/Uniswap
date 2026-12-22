import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { expect, test } from 'playwright/fixtures'
import { BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  clickExploreTokenTableRow,
  exploreChainLogoAltText,
  gotoExploreTokens,
  selectExploreTokensNetworkFromDropdown,
  waitForExploreTokenTableRow,
} from 'playwright/utils/exploreTokensE2e'
import {
  TestID,
  tokenExploreTableRowTestId,
} from 'uniswap/src/test/fixtures/testIDs'
import { USDT_ARBITRUM_ONE } from 'uniswap/src/constants/tokens'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

test.describe('Token explore', () => {
  test.describe.configure({ timeout: BACKEND_GRAPHQL_E2E_DESCRIBE_TIMEOUT_MS })

  test('should load token leaderboard', async ({ page }) => {
    await gotoExploreTokens(page, 'ethereum')

    const ethRow = page.getByTestId(tokenExploreTableRowTestId(NATIVE_CHAIN_ID))
    await expect(ethRow.getByTestId(TestID.TokenName)).toContainText('Ether')
    await expect(ethRow.getByTestId(TestID.ExploreTableVolumeCell)).toContainText('$')
    await expect(ethRow.getByTestId(TestID.ExploreTablePriceCell)).toContainText('$')
    await expect(ethRow.getByTestId(TestID.ExploreTableFdvCell)).toContainText('$')
  })

  test('should navigate to token detail page when row clicked', async ({ page }) => {
    await gotoExploreTokens(page, 'ethereum')
    await clickExploreTokenTableRow(page, tokenExploreTableRowTestId(NATIVE_CHAIN_ID))
    await expect(page).toHaveURL(/\/explore\/tokens\/ethereum\/NATIVE/)
  })

  test('should update when global network changed', async ({ page }) => {
    await gotoExploreTokens(page, 'ethereum')
    await expect(page.getByTestId(TestID.TokensNetworkFilterSelected)).toHaveAttribute(
      'alt',
      exploreChainLogoAltText('ethereum'),
    )
    await expect(page.getByTestId(tokenExploreTableRowTestId(NATIVE_CHAIN_ID))).toBeVisible()

    // Cannot switch global chain via wallet in E2E; navigate directly (Cypress workaround).
    await gotoExploreTokens(page, 'optimism', { waitForTable: false })
    await expect(page.getByTestId(TestID.TokensNetworkFilterSelected)).toHaveAttribute(
      'alt',
      exploreChainLogoAltText('optimism'),
    )
    await expect(
      page.getByTestId(tokenExploreTableRowTestId(NATIVE_CHAIN_ID)).getByTestId(TestID.ExploreTableNameCell),
    ).toContainText('Ethereum', { timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS })
  })

  test('should update when token explore table network changed', async ({ page }) => {
    await gotoExploreTokens(page, 'ethereum')
    await selectExploreTokensNetworkFromDropdown(page, 'optimism')
    await expect(page.getByTestId(TestID.TokensNetworkFilterSelected)).toHaveAttribute(
      'alt',
      exploreChainLogoAltText('optimism'),
    )
  })

  test('should show a L2 token even if the user is connected to a different network', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 })
    await gotoExploreTokens(page, 'ethereum')
    await selectExploreTokensNetworkFromDropdown(page, 'arbitrum')
    await expect(page.getByTestId(TestID.TokensNetworkFilterSelected)).toHaveAttribute(
      'alt',
      exploreChainLogoAltText('arbitrum'),
    )
    await waitForExploreTokenTableRow(page)
    const usdtAddress = USDT_ARBITRUM_ONE.address.toLowerCase()
    const usdtRow = page.getByTestId(tokenExploreTableRowTestId(usdtAddress))
    await expect(usdtRow).toBeVisible()
    await clickExploreTokenTableRow(page, tokenExploreTableRowTestId(usdtAddress))
    await expect(page).toHaveURL(`/explore/tokens/arbitrum/${usdtAddress}`)
  })
})
