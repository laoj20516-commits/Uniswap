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
  clearSmartWalletDelegationForE2e,
  expectEnableCalloutHidden,
  expectEnableCalloutVisible,
  gotoSmartWalletSwapPage,
  installLegacySwapRequestGuard,
  seedSmartWalletDelegationOnAnvil,
  stubSmartWalletTradingApi,
  waitForDelegationSyncAfterSeed,
  waitForSwap7702Request,
} from 'pages/Swap/smartWalletSwapExecutionE2e'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from 'uniswap/src/constants/caliburDeployments'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const ETH_TO_USDC_SWAP_PATH = `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`

test.describe('Smart Wallet EIP-7702 closed loop', () => {
  test.describe.configure({ mode: 'serial', timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS })

  test('shows enable callout when smart-wallet gate is on and wallet is not delegated', async ({
    page,
    anvil,
  }) => {
    await stubSmartWalletTradingApi(page)
    await clearSmartWalletDelegationForE2e(page)

    await gotoSmartWalletSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)
    await expectEnableCalloutVisible(page)
  })

  test('delegated wallet routes swap through POST /v1/swap_7702', async ({ page, anvil }) => {
    const legacySwapGuard = installLegacySwapRequestGuard(page)
    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

    await stubSmartWalletTradingApi(page)
    await seedSmartWalletDelegationOnAnvil(page)

    await gotoSmartWalletSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)
    await waitForDelegationSyncAfterSeed(page)
    await expectEnableCalloutHidden(page)

    const swap7702Promise = waitForSwap7702Request(page)
    const ethBefore = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })

    await fillSwapInputAmount(page, '0.01', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor })

    const swap7702Request = await swap7702Promise
    const body = swap7702Request.postDataJSON() as { smartContractDelegationAddress?: string }
    expect(body.smartContractDelegationAddress?.toLowerCase()).toBe(
      OFFICIAL_CALIBUR_DELEGATION_ADDRESS.toLowerCase(),
    )

    legacySwapGuard.assertLegacySwapNotCalled()
    await expectSwapFormReadyAfterSuccess(page, anvil)

    const ethAfter = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })
    expect(ethAfter).toBeLessThan(ethBefore)
  })

  test('post-swap nudge appears after successful swap when wallet is not delegated', async ({ page, anvil }) => {
    await stubSmartWalletTradingApi(page)
    await clearSmartWalletDelegationForE2e(page)

    await gotoSmartWalletSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)
    await expectEnableCalloutVisible(page)

    await fillSwapInputAmount(page, '0.01', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil)

    const notNow = page.getByTestId(TestID.SmartWalletNudgeNotNow)
    await expect(notNow).toBeVisible({
      timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS,
    })
    // Scope to the post-swap nudge modal — callout on the form uses the same headline copy.
    await expect(page.getByTestId(TestID.SmartWalletNudgeEnable)).toBeVisible()
    await expect(notNow).toHaveText(/^Not now$/i)
  })

  test('settings menu exposes smart wallet when gate is on', async ({ page, anvil }) => {
    await stubSmartWalletTradingApi(page)
    await clearSmartWalletDelegationForE2e(page)

    await gotoSmartWalletSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)

    await page.getByTestId(TestID.Web3StatusConnected).click()
    await page.getByTestId(TestID.WalletSettings).click()
    await page.getByTestId(TestID.SmartWalletSettingsButton).click()
    await expect(page.getByRole('button', { name: /^Enable smart wallet$/i })).toBeVisible()
  })
})
