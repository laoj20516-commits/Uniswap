import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { HAYDEN_ADDRESS } from 'pages/MiniPortfolio/MiniPortfolioAccounts.e2e.shared'
import {
  createIsEthereumJsonRpcEthCallResponse,
  ethereumMainnetRpcHostsFromEnv,
} from 'playwright/utils/ensMainnetRpcE2e'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { emitAccountsChanged } from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Mini Portfolio account identity — ENS', () => {
  test('fetches ENS name', async ({ page }) => {
    const haydenENS = 'hayden.eth'

    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()

    const ensEthCallDone = page.waitForResponse(
      createIsEthereumJsonRpcEthCallResponse(ethereumMainnetRpcHostsFromEnv()),
      { timeout: PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS },
    )
    await emitAccountsChanged(page, HAYDEN_ADDRESS)
    const ensEthCall = await ensEthCallDone
    if (!ensEthCall.ok()) {
      throw new Error(
        `ENS reverse lookup eth_call should succeed (got HTTP ${ensEthCall.status()} ${ensEthCall.url()})`,
      )
    }

    const status = page.getByTestId(TestID.AccountDrawerStatus)
    // Require ENS — shortened address alone must not green-light a failed reverse lookup.
    // Use ENS budget (not hover prefetch 15s) — reverse via /api/rpc → Anvil can exceed post-shell.
    await expect(status.getByText(haydenENS)).toBeVisible({
      timeout: PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
    })
    await expect(status.getByText('0x50EC...79C3')).toBeVisible({
      timeout: PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
    })
  })
})
