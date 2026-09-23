import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  confirmSwapReview,
  expectSwapFormReadyAfterSuccess,
  fillSwapInputAmount,
  openSwapReviewFromForm,
} from 'pages/Swap/swapExecutionE2e'
import {
  connectExtensionForBatchedSwap,
  gotoBatchedSwapExtensionPage,
  installExtensionEip5792Monitor,
  prepareBatchedSwapExtensionWallet,
} from 'pages/Swap/batchedSwapExtensionE2e'
import {
  installLegacySwapRequestGuard,
  waitForSwap5792Request,
} from 'pages/Swap/batchedSwapExecutionE2e'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import type { Address } from 'viem'

const DAI_TO_USDC_SWAP_PATH = `/swap?inputCurrency=${USDC_MAINNET.address}&outputCurrency=0x6B175474E89094C44Da98b954EedeAC495271d0F`

test.describe('EIP-5792 batched swap via Uniswap Extension', () => {
  test.describe.configure({ mode: 'serial', timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS })

  test('extension wallet_sendCalls completes batch after swap_5792', async ({ page, anvil }) => {
    const legacySwapGuard = installLegacySwapRequestGuard(page)
    const eip5792Monitor = installExtensionEip5792Monitor(page)

    await prepareBatchedSwapExtensionWallet(page)
    await gotoBatchedSwapExtensionPage(page, DAI_TO_USDC_SWAP_PATH, anvil)
    await connectExtensionForBatchedSwap(page)

    const swap5792Promise = waitForSwap5792Request(page)
    const usdcBefore = await anvil.getErc20Balance(USDC_MAINNET.address as Address)

    await fillSwapInputAmount(page, '10', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil)

    const swap5792Request = await swap5792Promise
    const body = (await (await swap5792Request.response())?.json()) as { calls?: unknown[] }
    expect(body.calls?.length ?? 0).toBeGreaterThanOrEqual(1)

    const sendCallsInvocation = await eip5792Monitor.waitForSendCalls()
    expect(sendCallsInvocation.atomicRequired).toBe(true)
    expect(sendCallsInvocation.callCount).toBeGreaterThanOrEqual(1)

    const settledBatch = await eip5792Monitor.waitForBatchSettled()
    expect(settledBatch.status).toBe(200)
    expect(settledBatch.receiptCount).toBeGreaterThanOrEqual(1)

    legacySwapGuard.assertLegacySwapNotCalled()
    await expectSwapFormReadyAfterSuccess(page, anvil)

    const usdcAfter = await anvil.getErc20Balance(USDC_MAINNET.address as Address, TEST_WALLET_ADDRESS)
    expect(usdcAfter).toBeLessThan(usdcBefore)
  })
})
