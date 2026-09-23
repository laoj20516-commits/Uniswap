import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  clickEnableSmartWallet,
  connectUniswapExtensionWallet,
  expectEnableCalloutHidden,
  expectEnableCalloutVisible,
  gotoSmartWalletExtensionEnablePage,
  installPlaywrightUniswapExtensionProvider,
  stubSmartWalletDelegationToggle,
  stubSmartWalletTradingApi,
  waitForDelegationSyncAfterEnable,
} from 'pages/Swap/smartWalletExtensionEnableE2e'
import {
  seedSmartWalletDelegationOnAnvil,
  waitForCheckDelegationResponse,
  waitForDelegationSyncAfterSeed,
} from 'pages/Swap/smartWalletSwapExecutionE2e'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { clearAnvilEip7702Delegation } from 'test-fixtures/anvil/testWallet'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from 'uniswap/src/constants/caliburDeployments'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const ETH_TO_USDC_SWAP_PATH = `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`

test.describe('Smart Wallet enable via Uniswap Extension (EIP-7702)', () => {
  test.describe.configure({ mode: 'serial', timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS })

  test('connects extension, enable triggers wallet_signAuthorization, and hides callout after delegation', async ({
    page,
    anvil,
  }) => {
    const delegationState = { value: false }

    const signAuthorizationMonitor = await installPlaywrightUniswapExtensionProvider(page, {
      onDelegationApplied: () => {
        delegationState.value = true
      },
    })

    await stubSmartWalletTradingApi(page)
    // LIFO: register after trading stubs so check_delegation fulfill wins over continue handlers.
    await stubSmartWalletDelegationToggle(page, delegationState)
    await clearAnvilEip7702Delegation(resolveAnvilMainnetRpcHttpUrl(), [TEST_WALLET_ADDRESS])

    await gotoSmartWalletExtensionEnablePage(page, ETH_TO_USDC_SWAP_PATH, anvil)
    await connectUniswapExtensionWallet(page)
    await expectEnableCalloutVisible(page)

    // Register before enable: refreshDelegation POSTs check_delegation (API is Redux SoT).
    const checkDelegationAfterEnable = waitForCheckDelegationResponse(page, true)

    await clickEnableSmartWallet(page, { processBridgeJobs: signAuthorizationMonitor.processBridgeJobs })
    await signAuthorizationMonitor.waitForCall()
    await expect
      .poll(() => delegationState.value, {
        timeout: SWAP_EXECUTION_DESCRIBE_TIMEOUT_MS,
        message: 'EIP-7702 delegation was not applied after wallet_signAuthorization',
      })
      .toBe(true)

    const calls = await page.evaluate(() => {
      const entries = (window as unknown as { __playwrightWalletSignAuthorizationCalls?: Array<{ params?: unknown[] }> })
        .__playwrightWalletSignAuthorizationCalls
      return entries ?? []
    })
    expect(calls.length).toBeGreaterThanOrEqual(1)
    const auth = (calls[0]?.params?.[0] ?? {}) as { address?: string; contractAddress?: string }
    expect((auth.contractAddress ?? auth.address)?.toLowerCase()).toBe(
      OFFICIAL_CALIBUR_DELEGATION_ADDRESS.toLowerCase(),
    )

    await checkDelegationAfterEnable
    await waitForDelegationSyncAfterEnable(page)
    await expectEnableCalloutHidden(page)
  })

  test('settings disable revokes delegation and check_delegation reflects inactive', async ({ page, anvil }) => {
    const delegationState = { value: true }
    await stubSmartWalletDelegationToggle(page, delegationState)

    await installPlaywrightUniswapExtensionProvider(page, {
      onDelegationApplied: () => {
        delegationState.value = false
      },
    })
    await stubSmartWalletTradingApi(page)
    await seedSmartWalletDelegationOnAnvil(page)
    await stubSmartWalletDelegationToggle(page, delegationState)

    await gotoSmartWalletExtensionEnablePage(page, ETH_TO_USDC_SWAP_PATH, anvil)
    await connectUniswapExtensionWallet(page)
    await waitForDelegationSyncAfterSeed(page)
    await expectEnableCalloutHidden(page)

    await page.getByTestId(TestID.Web3StatusConnected).click()
    await page.getByTestId(TestID.WalletSettings).click()
    await page.getByTestId(TestID.SmartWalletSettingsButton).click()
    await expect(page.getByRole('button', { name: /^Disable$|^禁用$/i })).toBeVisible()

    delegationState.value = false
    await stubSmartWalletDelegationToggle(page, delegationState)

    // Register before disable: revoke refreshDelegation POSTs check_delegation (API SoT).
    const checkDelegationAfterRevoke = waitForCheckDelegationResponse(page, false)

    await page.getByRole('button', { name: /^Disable$|^禁用$/i }).click()
    await checkDelegationAfterRevoke
  })
})
