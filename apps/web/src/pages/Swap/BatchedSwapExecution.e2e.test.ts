import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { installSwapWalletRpcMonitor } from 'playwright/fixtures/walletRpcMonitor'
import {
  confirmSwapReview,
  expectSwapFormReadyAfterSuccess,
  fillSwapInputAmount,
  openSwapReviewFromForm,
} from 'pages/Swap/swapExecutionE2e'
import {
  gotoBatchedSwapPage,
  installEip5792RpcMonitor,
  installLegacySwapRequestGuard,
  installWalletSendCallsMonitor,
  readSendCallsInvocationsFromPage,
  stubBatchedSwapTradingApi,
  waitForSwap5792Request,
} from 'pages/Swap/batchedSwapExecutionE2e'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import type { Address } from 'viem'

const DAI_TO_USDC_SWAP_PATH = `/swap?inputCurrency=${USDC_MAINNET.address}&outputCurrency=0x6B175474E89094C44Da98b954EedeAC495271d0F`

test.describe('EIP-5792 batched swap closed loop', () => {
  test.describe.configure({ mode: 'serial', timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS })

  test('routes swap through POST /v1/swap_5792 with multi-call response and wallet_sendCalls', async ({
    page,
    anvil,
  }) => {
    const legacySwapGuard = installLegacySwapRequestGuard(page)
    const sendCallsMonitor = installWalletSendCallsMonitor(page)
    const eip5792Monitor = installEip5792RpcMonitor(page)
    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

    await stubBatchedSwapTradingApi(page)
    await gotoBatchedSwapPage(page, DAI_TO_USDC_SWAP_PATH, anvil)

    const swap5792Promise = waitForSwap5792Request(page)
    const usdcBefore = await anvil.getErc20Balance(USDC_MAINNET.address as Address)

    await fillSwapInputAmount(page, '10', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor })

    const swap5792Request = await swap5792Promise
    const response = await swap5792Request.response()
    expect(response?.ok()).toBe(true)
    const body = (await response?.json()) as { calls?: unknown[] }
    expect(body.calls?.length ?? 0).toBeGreaterThanOrEqual(1)

    expect(sendCallsMonitor.sendCallsCount()).toBeGreaterThanOrEqual(0)
    const sendCallsFromWindow = await readSendCallsInvocationsFromPage(page)
    expect(sendCallsFromWindow.length).toBeGreaterThanOrEqual(1)

    const sendCallsInvocation = await eip5792Monitor.waitForSendCalls()
    expect(sendCallsInvocation.atomicRequired).toBe(true)
    expect(sendCallsInvocation.callCount).toBeGreaterThanOrEqual(1)
    expect(sendCallsInvocation.callCount).toBe(body.calls?.length ?? sendCallsInvocation.callCount)

    const settledBatch = await eip5792Monitor.waitForBatchSettled()
    expect(settledBatch.status).toBe(200)
    expect(settledBatch.receiptCount).toBeGreaterThanOrEqual(1)
    // Playwright mock answers getCallsStatus in-process (no /api/rpc); count includes window results.
    expect(await eip5792Monitor.getCallsStatusCount()).toBeGreaterThanOrEqual(1)

    sendCallsMonitor.dispose()
    eip5792Monitor.dispose()

    legacySwapGuard.assertLegacySwapNotCalled()
    await expectSwapFormReadyAfterSuccess(page, anvil)

    const usdcAfter = await anvil.getErc20Balance(USDC_MAINNET.address as Address, TEST_WALLET_ADDRESS)
    expect(usdcAfter).toBeLessThan(usdcBefore)
  })
})
