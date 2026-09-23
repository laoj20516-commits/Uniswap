import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { isPlaywrightGraphqlRequestUrl } from 'playwright/fixtures/graphql'
import { installSwapWalletRpcMonitor } from 'playwright/fixtures/walletRpcMonitor'
import {
  prepareAnvilForkSwapTradingApi,
  seedE2eSwapSlippageTolerance,
} from 'playwright/utils/e2eSwapSlippage'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import {
  confirmSwapReview,
  expectSwapFormReadyAfterSuccess,
  fillSwapInputAmount,
  gotoSwapPage,
  openSwapReviewFromForm,
} from 'pages/Swap/swapExecutionE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

function buildActivityHistoryGraphqlBody(nonce: number) {
  return {
    data: {
      portfolios: [
        {
          id: 'UG9ydGZvbGlvOjB4NUNlYUI3NGU0NDZkQmQzYkY2OUUyNzcyMDBGMTI5ZDJiQzdBMzdhMQ==',
          assetActivities: [
            {
              id: 'QXNzZXRBY3Rpdml0eTpWSEpoYm5OaFkzUnBiMjQ2TUhnME5tUm1PVGs0T0RrNVl6UmtNR1kzWTJNNE9HRTVNVFEzTURBME9EWmtOVGhrTURnNFpqbG1NelkxTnpRM1l6WXdZek15WVRFNE4yWXlaRFEwWVdVNFh6QjRZV1EyWXpCa05XTmlOVEZsWWpjMU5qUTFaRGszT1RneE4yRTJZVEkxTmpreU1UbG1ZbVE1Wmw4d2VEQXpOR0UwTURjMk5EUTROV1kzWlRBNFkyRXhOak0yTm1VMU1ETTBPVEZoTm1GbU56ZzFNR1E9',
              timestamp: 1681150079,
              type: 'UNKNOWN',
              chain: 'ETHEREUM',
              transaction: {
                id: 'VHJhbnNhY3Rpb246MHg0NmRmOTk4ODk5YzRkMGY3Y2M4OGE5MTQ3MDA0ODZkNThkMDg4ZjlmMzY1NzQ3YzYwYzMyYTE4N2YyZDQ0YWU4XzB4YWQ2YzBkNWNiNTFlYjc1NjQ1ZDk3OTgxN2E2YTI1NjkyMTlmYmQ5Zl8weDAzNGE0MDc2NDQ4NWY3ZTA4Y2ExNjM2NmU1MDM0OTFhNmFmNzg1MGQ=',
                blockNumber: 17019453,
                hash: '0x46df998899c4d0f7cc88a914700486d58d088f9f365747c60c32a187f2d44ae8',
                status: 'CONFIRMED',
                to: '0x034a40764485f7e08ca16366e503491a6af7850d',
                from: TEST_WALLET_ADDRESS,
                nonce,
                __typename: 'Transaction',
              },
              assetChanges: [],
              __typename: 'AssetActivity',
            },
            {
              id: 'QXNzZXRBY3Rpdml0eTpWSEpoYm5OaFkzUnBiMjQ2TUhneE16UXpaR1ppTlROaE9XRmpNR00yWW1aaVpqUTNNRFEyWWpObFkyRXhORGN3TUdZd00yWXhOMkV3WWpnM1pqWXpPRFpsWVRnNU16QTRNVFZtWmpoaFh6QjRZMkUzTXpOalkySm1OelZoTXpnME1ERXhPR1ZpT1RjNU9EVTJOemRpTkdRMk56TTBZemMwWmw4d2VERmlOVEUxTkdGaE5HSTRaakF5TjJJNVptUXhPVE0wTVRFek1tWmpPV1JoWlRFd1pqY3pOVGs9',
              timestamp: 1681149995,
              type: 'SEND',
              chain: 'ETHEREUM',
              transaction: {
                id: 'VHJhbnNhY3Rpb246MHgxMzQzZGZiNTNhOWFjMGM2YmZiZjQ3MDQ2YjNlY2ExNDcwMGYwM2YxN2EwYjg3ZjYzODZlYTg5MzA4MTVmZjhhXzB4Y2E3MzNjY2JmNzVhMzg0MDExOGViOTc5ODU2NzdiNGQ2NzM0Yzc0Zl8weDFiNTE1NGFhNGI4ZjAyN2I5ZmQxOTM0MTEzMmZjOWRhZTEwZjczNTk=',
                blockNumber: 17019446,
                hash: '0x1343dfb53a9ac0c6bfbf47046b3eca14700f03f17a0b87f6386ea8930815ff8a',
                status: 'CONFIRMED',
                to: '0x1b5154aa4b8f027b9fd19341132fc9dae10f7359',
                from: TEST_WALLET_ADDRESS,
                nonce: nonce + 1,
                __typename: 'Transaction',
              },
              assetChanges: [
                {
                  __typename: 'TokenTransfer',
                  id: 'VG9rZW5UcmFuc2ZlcjoweDVjZWFiNzRlNDQ2ZGJkM2JmNjllMjc3MjAwZjEyOWQyYmM3YTM3YTFfMHhiMWRjNDlmMDY1N2FkNTA1YjUzNzUyN2RkOWE1MDk0YTM2NTkzMWMxXzB4MTM0M2RmYjUzYTlhYzBjNmJmYmY0NzA0NmIzZWNhMTQ3MDBmMDNmMTdhMGI4ZWE4OTMwODE1ZmY4YQ==',
                  asset: {
                    id: 'VG9rZW46RVRIRVJFVU1fMHgxY2MyYjA3MGNhZjAxNmE3ZGRjMzA0N2Y5MzI3MmU4Yzc3YzlkZGU5',
                    name: 'USD Coin (USDC)',
                    symbol: 'USDC',
                    address: '0x1cc2b070caf016a7ddc3047f93272e8c77c9dde9',
                    decimals: 6,
                    chain: 'ETHEREUM',
                    standard: null,
                    project: {
                      id: 'VG9rZW5Qcm9qZWN0OkVUSUVSRVVNXzB4MWNjMmIwNzBjYWYwMTZhN2RkYzMwNDdmOTMyNzJlOGM3N2M5ZGRlOQ==',
                      isSpam: true,
                      logo: null,
                      __typename: 'TokenProject',
                    },
                    __typename: 'Token',
                  },
                  tokenStandard: 'ERC20',
                  quantity: '18011.212084',
                  sender: TEST_WALLET_ADDRESS,
                  recipient: '0xb1dc49f0657ad505b537527dd9a5094a365931c1',
                  direction: 'OUT',
                  transactedValue: null,
                },
              ],
              __typename: 'AssetActivity',
            },
          ],
          __typename: 'Portfolio',
        },
      ],
    },
  }
}

test.describe('mini-portfolio activity history', () => {
  test.describe.configure({ mode: 'serial' })

  test('should deduplicate activity history by nonce', async ({ page, anvil }) => {
    const nonceHex = await fetch('http://127.0.0.1:8545', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getTransactionCount',
        params: [TEST_WALLET_ADDRESS, 'latest'],
      }),
    })
      .then((res) => res.json() as Promise<{ result?: string }>)
      .then((json) => json.result ?? '0x0')
    // Nonce the upcoming swap will consume — only mock Activity *after* confirm succeeds.
    const swapNonce = Number.parseInt(String(nonceHex), 16)

    await seedE2eSwapSlippageTolerance(page)
    await prepareAnvilForkSwapTradingApi(page)
    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)
    await gotoSwapPage(page, `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`, anvil)

    await fillSwapInputAmount(page, '0.01', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor })
    await expectSwapFormReadyAfterSuccess(page, anvil)
    const closeIcon = page.getByTestId(TestID.ConfirmationCloseIcon)
    if (await closeIcon.isVisible().catch(() => false)) {
      await closeIcon.click()
    }

    // Register after seal so findCancelTx cannot delete the live Redux pending hash mid-confirm.
    // Use `fallback()` (not `continue()`) for non-Activity ops so fixture `PortfolioBalances` stub
    // still applies — `continue()` hits live GraphQL, empty USD → EmptyWallet (no mini-portfolio-navbar).
    // Same contract as `tdpChartGraphqlMocks` / Adaptive TokenBalances + AuthenticatedHeader.
    await page.route((url) => isPlaywrightGraphqlRequestUrl(url), async (route) => {
      const postData = route.request().postData()
      if (!postData) {
        await route.fallback()
        return
      }
      try {
        const { operationName } = JSON.parse(postData) as { operationName?: string }
        if (operationName === 'ActivityWeb' || operationName === 'TransactionList') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(buildActivityHistoryGraphqlBody(swapNonce)),
          })
          return
        }
      } catch {
        // fall through
      }
      await route.fallback()
    })

    await page.getByTestId(TestID.Web3StatusConnected).click()
    await expect(page.getByTestId(TestID.AccountDrawer)).toBeVisible()
    await page.getByTestId(TestID.MiniPortfolioNavbar).getByText('Activity').click()

    await expect(page.getByTestId(TestID.MiniPortfolioPage).getByText('Swapping')).toHaveCount(0)
  })
})
