import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { stubListPositions } from 'playwright/utils/connectRpcStubs'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('mini-portfolio pools tab', () => {
  test('shows empty pools state when ListPositions returns no positions', async ({ page }) => {
    // Register stub before navigation / drawer open so live ListPositions cannot win the race.
    await stubListPositions(page, {
      openFixture: 'mini-portfolio/list_positions_empty.json',
      closedFixture: 'mini-portfolio/list_positions_empty.json',
    })
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()

    await page.getByTestId(TestID.MiniPortfolioNavbar).getByText(/Pools|资金池|資產池/i).click()
    await expect(page.getByTestId(TestID.MiniPortfolioPage)).toContainText(
      /No pools yet|还没有资金池|尚未有資產池/i,
    )
  })

  test('renders liquidity positions from ListPositions REST mock', async ({ page }) => {
    await stubListPositions(page)
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()

    await page.getByTestId(TestID.MiniPortfolioNavbar).getByText(/Pools|资金池|資產池/i).click()
    const panel = page.getByTestId(TestID.MiniPortfolioPage)
    await expect(panel.getByText('ETH')).toBeVisible()
    await expect(panel.getByText('USDT')).toBeVisible()
    await expect(panel.getByText('Position')).toBeVisible()
  })
})
