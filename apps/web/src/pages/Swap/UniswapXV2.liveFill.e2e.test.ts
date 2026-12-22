/**
 * UniswapX V2 live fill — local production closed loop:
 * Trading API DUTCH_V2 quote → sign → POST /order → local cosign + Anvil reactor.execute → DAI↑.
 *
 * Does **not** stub the quote: backend `generateDutchV2Quote` assigns Permit2 nonce
 * (`generateNonceNumber`) and Permit2 typed data (`createPermitDataFromEncodedV2Order`).
 * Warm stack enables `UNISWAPX_LOCAL_COSIGNER` + `UNISWAPX_LOCAL_FILL_*` via `start-backend-e2e.mjs`.
 *
 * Local: on by default with `yarn playwright:test` (warm stack) / non-CI.
 * Dedicated: `yarn playwright:test:uniswapx-live-fill`
 * Opt out: `UNISWAPX_E2E_LIVE_FILL=0`
 */

import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { SWAP_E2E_TX_SUCCESS_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { installSwapWalletRpcMonitor, ensureSwapWalletProviderPatched } from 'playwright/fixtures/walletRpcMonitor'
import { isUniswapXLiveFillE2eEnabled } from 'playwright/utils/uniswapxStubs'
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
const DAI_ADDRESS = assume0xAddress(DAI.address)
const UNISWAPX_E2E_AMOUNT_RAW = '300000000'
/**
 * Mainnet Dutch_V2 reactor (`@uniswap/uniswapx-sdk` / `@laotl5342/uniswapx-sdk`
 * `getReactor(1, Dutch_V2)`). Permit2 SignatureTransfer spender must match the
 * quote's `orderInfo.reactor` or local filler hits TRANSFER_FROM_FAILED.
 */
const V2_REACTOR = assume0xAddress('0x00000011F84B9aa48e5f8aA8B9897600006289Be')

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

test.describe('UniswapX v2 live fill', () => {
  test.skip(
    !isUniswapXLiveFillE2eEnabled(),
    'UniswapX live fill disabled (CI default, or UNISWAPX_E2E_LIVE_FILL=0). Local warm stack enables it.',
  )
  test.beforeEach(async ({ anvil }) => {
    await anvil.setErc20Balance(USDC_ADDRESS, 300_000_000n)
    await setMaxTokenAllowanceForPermit2OnAnvil(ANVIL_RPC, WALLET, USDC_ADDRESS)
    // UniswapX pulls via Permit2 → reactor (not Universal Router).
    await setPermit2AllowanceOnAnvil(ANVIL_RPC, WALLET, USDC_ADDRESS, V2_REACTOR)
    await anvil.mine({ blocks: 1 })

    await warmCheckApprovalOnBackend({
      walletAddress: WALLET,
      token: USDC_MAINNET.address,
      amount: UNISWAPX_E2E_AMOUNT_RAW,
      expectApprovalTx: false,
      failClosed: true,
    })
  })

  test('should fill DUTCH_V2 on Anvil and increase DAI balance', async ({ page, anvil }) => {
    await installSwapWalletRpcMonitor(page)
    await seedE2eSwapSlippageTolerance(page)

    const daiBefore = await anvil.getErc20Balance(DAI_ADDRESS)

    await gotoSwapPage(
      page,
      `/swap/?inputCurrency=${USDC_MAINNET.address}&outputCurrency=${DAI.address}`,
      anvil,
      { enableUniswapX: true },
    )
    await expectE2eSwapGasEthOnChain(anvil)

    const uniswapXQuoteReady = page.waitForResponse(async (res) => {
      if (
        res.status() !== 200 ||
        res.request().method() !== 'POST' ||
        !(
          res.url().includes('/api/quote') ||
          res.url().includes('/v2/quote') ||
          res.url().includes('/v1/quote') ||
          res.url().includes('/quote')
        )
      ) {
        return false
      }
      try {
        const body = (await res.json()) as { routing?: string }
        return body.routing === 'DUTCH_V2'
      } catch {
        return false
      }
    })
    await fillSwapInputAmount(page, '300', { waitForQuote: false })
    await uniswapXQuoteReady

    await openSwapReviewFromForm(page)
    await ensureSwapWalletProviderPatched(page)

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
    const submitRes = await orderSubmit
    const submitJson = (await submitRes.json()) as {
      orderHash?: string
      hash?: string
      orderId?: string
    }
    // Trading API `OrderResponse.orderId`; gateway RFQ/order may return `orderHash` / `hash`.
    const submittedOrderId = submitJson.orderHash ?? submitJson.hash ?? submitJson.orderId
    expect(submittedOrderId).toMatch(/^0x[a-fA-F0-9]{64}$/)

    await expect(page.getByText(/Swap success!|Swapped/i).first()).toBeVisible({
      timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS,
    })

    await expect
      .poll(async () => anvil.getErc20Balance(DAI_ADDRESS), {
        timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS,
      })
      .toBeGreaterThan(daiBefore)
  })
})
