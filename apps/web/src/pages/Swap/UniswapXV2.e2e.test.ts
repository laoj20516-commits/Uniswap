import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { SWAP_E2E_TX_SUCCESS_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { installSwapWalletRpcMonitor, ensureSwapWalletProviderPatched } from 'playwright/fixtures/walletRpcMonitor'
import {
  stubUniswapXFillReceipt,
  stubUniswapXOrderEndpoints,
  stubUniswapXOrderFilled,
  stubUniswapXQuoteWith,
} from 'playwright/utils/uniswapxStubs'
import { expectE2eSwapGasEthOnChain } from 'playwright/utils/e2eSwapBalance'
import { seedE2eSwapSlippageTolerance } from 'playwright/utils/e2eSwapSlippage'
import { domClick } from 'playwright/utils/domClick'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  setMaxTokenAllowanceForPermit2OnAnvil,
  setPermit2AllowanceOnAnvil,
} from 'test-fixtures/anvil/permit2Anvil'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/testWallet'
import {
  fillSwapInputAmount,
  gotoSwapPage,
  openSwapReviewFromForm,
} from 'pages/Swap/swapExecutionE2e'
import { warmCheckApprovalOnBackend } from 'playwright/utils/e2eSwapSlippage'
import { assume0xAddress } from 'utils/wagmi'

const ANVIL_RPC = resolveAnvilMainnetRpcHttpUrl()
const WALLET = assume0xAddress(TEST_WALLET_ADDRESS)
const USDC_ADDRESS = assume0xAddress(USDC_MAINNET.address)
/** 300 USDC (6 decimals) — matches the form amount so warm check_approval hits the UI query key. */
const UNISWAPX_E2E_AMOUNT_RAW = '300000000'

const QuoteWhereUniswapXIsBetter = 'uniswapx-v2/quote1.json'

function isUniswapXOrderSubmitResponse(res: {
  url: () => string
  request: () => { method: () => string }
}): boolean {
  if (res.request().method() !== 'POST') {
    return false
  }
  const url = res.url()
  return (
    url.includes('/api/trading/v1/order') ||
    url.includes('/api/order') ||
    url.includes('/v1/order') ||
    url.includes('/v2/rfq') ||
    url.includes('/rfq')
  )
}

test.describe('UniswapX v2', () => {
  test.beforeEach(async ({ page }) => {
    await stubUniswapXFillReceipt(page)
  })

  test.describe('Orders', () => {
    test.beforeEach(async ({ page, anvil }) => {
      await anvil.setErc20Balance(USDC_ADDRESS, 300_000_000n)
      await setMaxTokenAllowanceForPermit2OnAnvil(ANVIL_RPC, WALLET, USDC_ADDRESS)
      await setPermit2AllowanceOnAnvil(ANVIL_RPC, WALLET, USDC_ADDRESS)
      await anvil.mine({ blocks: 1 })

      // Prime check_approval (approval:null) so review CTA is not cold-started under Anvil load.
      await warmCheckApprovalOnBackend({
        walletAddress: WALLET,
        token: USDC_MAINNET.address,
        amount: UNISWAPX_E2E_AMOUNT_RAW,
        expectApprovalTx: false,
        failClosed: true,
      })

      await stubUniswapXQuoteWith(page, QuoteWhereUniswapXIsBetter)
      await stubUniswapXOrderEndpoints(page, TEST_WALLET_ADDRESS.toLowerCase())
    })

    test('can swap exact-in trades using uniswapX', async ({ page, anvil }) => {
      await installSwapWalletRpcMonitor(page)
      await seedE2eSwapSlippageTolerance(page)
      await gotoSwapPage(
        page,
        `/swap/?inputCurrency=${USDC_MAINNET.address}&outputCurrency=${DAI.address}`,
        anvil,
        { enableUniswapX: true },
      )
      // ERC-20 input: production UI shows USDC balance, not Anvil's native ETH label.
      await expectE2eSwapGasEthOnChain(anvil)

      const uniswapXQuoteReady = page.waitForResponse(
        (res) =>
          res.status() === 200 &&
          (res.url().includes('/api/quote') ||
            res.url().includes('/v2/quote') ||
            res.url().includes('/v1/quote') ||
            res.url().includes('/quote')) &&
          res.request().method() === 'POST',
      )
      await fillSwapInputAmount(page, '300', { waitForQuote: false })
      await uniswapXQuoteReady

      await expect(page.getByTestId(TestID.AmountInputIn)).toHaveValue('300')
      await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible()

      await openSwapReviewFromForm(page)
      await ensureSwapWalletProviderPatched(page)

      // Cypress parity: wait for EIP-712 sign then order POST (Trading API /order or gateway /rfq).
      const signTypedData = page.waitForRequest(
        (req) => {
          if (req.method() !== 'POST') {
            return false
          }
          const url = req.url()
          if (!url.includes('/api/rpc') && !url.includes(':8545')) {
            return false
          }
          const body = req.postData() ?? ''
          return body.includes('eth_signTypedData')
        },
        { timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS },
      )
      const orderSubmit = page.waitForResponse(
        (res) => isUniswapXOrderSubmitResponse(res) && res.status() >= 200 && res.status() < 300,
        { timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS },
      )
      const reviewSwap = page
        .locator(`[data-testid="${TestID.SwapReviewModal}"][data-state="open"]`)
        .getByTestId(TestID.Swap)
      await expect(reviewSwap).toBeEnabled({ timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS })
      await domClick(reviewSwap)
      await signTypedData
      await orderSubmit

      // Production UniswapX closed loop: ConfirmSwapModal pending title and/or
      // ActivityPopup Order title ("Swapping") + UniswapX learn-more link (Cypress parity).
      await expect(
        page
          .getByTestId(TestID.PendingModalContentTitle)
          .or(page.getByText(/Swap submitted|Swap pending|Swapping/i))
          .or(page.getByText(/Learn more about swapping with UniswapX/i))
          .first(),
      ).toBeVisible({
        timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS,
      })

      const filledStatusSeen = page.waitForResponse(
        async (res) => {
          if (res.request().method() !== 'GET' || res.status() !== 200) {
            return false
          }
          if (!res.url().includes('/orders')) {
            return false
          }
          try {
            const body = (await res.json()) as { orders?: Array<{ orderStatus?: string }> }
            return body.orders?.some((order) => /filled/i.test(order.orderStatus ?? '')) === true
          } catch {
            return false
          }
        },
        { timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS },
      )
      await stubUniswapXOrderFilled(page, TEST_WALLET_ADDRESS.toLowerCase())
      await filledStatusSeen

      // Saga path: FILLED → addTransaction + finalize → ActivityPopup "Swapped".
      await expect
        .poll(
          async () =>
            (await page
              .getByTestId(TestID.ActivityPopup)
              .getByText(/^Swapped$/i)
              .isVisible()
              .catch(() => false)) ||
            (await page.getByText(/Swap success!/i).isVisible().catch(() => false)),
          {
            timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS,
            message: 'expected UniswapX FILLED ActivityPopup title Swapped',
          },
        )
        .toBe(true)
    })
  })
})
