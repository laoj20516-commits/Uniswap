import { MaxUint160, MaxUint256 } from '@uniswap/permit2-sdk'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { installSwapWalletRpcMonitor, ensureSwapWalletProviderPatched } from 'playwright/fixtures/walletRpcMonitor'
import { setAnvilAutomine } from 'playwright/utils/anvilAutomine'
import { advanceAnvilBlockTimestamp, mineAnvilResilient } from 'playwright/utils/anvilMineResilient'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/testWallet'
import {
  clearTokenAndPermit2ApprovalsOnAnvil,
  getPermit2AllowanceOnAnvil,
  getTokenAllowanceForPermit2OnAnvil,
  PERMIT2_E2E_MAX_UINT160,
  PERMIT2_E2E_MAX_UINT256,
  setMaxTokenAllowanceForPermit2OnAnvil,
  setPermit2AllowanceOnAnvil,
} from 'test-fixtures/anvil/permit2Anvil'
import {
  stabilizeAnvilBeforeSnapshot,
  waitForAnvilRpcReady,
} from 'test-fixtures/anvil/testWallet'
import { DAI, USDT } from 'uniswap/src/constants/tokens'
import { PERMIT2_E2E_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  beginWaitForPermit2ApprovalCheck,
  confirmPermit2SwapReview,
  gotoPermit2SwapPage,
  openPermit2ApprovalReviewFromForm,
  openPermit2PreApprovedReviewFromForm,
} from 'pages/Swap/permit2E2e'
import { expectSwapFormReadyAfterSuccess, fillSwapInputAmount } from 'pages/Swap/swapExecutionE2e'
import {
  warmCheckApprovalOnBackend,
  warmClassicTradingQuoteOnBackend,
} from 'playwright/utils/e2eSwapSlippage'
import { assume0xAddress } from 'utils/wagmi'

const ANVIL_RPC = resolveAnvilMainnetRpcHttpUrl()
const DAI_ADDRESS = assume0xAddress(DAI.address)
const WALLET = assume0xAddress(TEST_WALLET_ADDRESS)
const DAI_TO_USDT_PATH = `/swap/?inputCurrency=${DAI.address}&outputCurrency=${USDT.address}`
/** 0.01 DAI — same amount the form enters so warm check_approval matches the UI query key. */
const PERMIT2_E2E_AMOUNT_RAW = '10000000000000000'

test.describe('Permit2', () => {
  // Isolated serial chain: do not interleave with SwapExecution in the same worker batch without Anvil revert.
  test.describe.configure({ mode: 'serial', timeout: PERMIT2_E2E_DESCRIBE_TIMEOUT_MS })

    test.beforeAll(async () => {
    await waitForAnvilRpcReady(ANVIL_RPC, { timeoutMs: 15_000 })
    await warmClassicTradingQuoteOnBackend({
      tokenIn: DAI.address,
      tokenOut: USDT.address,
      amount: PERMIT2_E2E_AMOUNT_RAW,
      failClosed: true,
    })
    // Full handler warm (not only startup eth_call): first UI check_approval must not cold-start.
    await warmCheckApprovalOnBackend({
      walletAddress: WALLET,
      token: DAI.address,
      amount: PERMIT2_E2E_AMOUNT_RAW,
      failClosed: true,
    })
  })

  test.beforeEach(async ({ anvil }) => {
    await waitForAnvilRpcReady(ANVIL_RPC)
    await setAnvilAutomine(true)
    await anvil.setErc20Balance(DAI_ADDRESS, 10n ** 18n)
    await mineAnvilResilient(anvil)
  })

  test.afterEach(async () => {
    await setAnvilAutomine(true)
  })

  test.describe('approval process', () => {
    test.beforeEach(async ({ anvil }) => {
      await waitForAnvilRpcReady(ANVIL_RPC)
      await setAnvilAutomine(false)
      await clearTokenAndPermit2ApprovalsOnAnvil(ANVIL_RPC, WALLET, DAI_ADDRESS)
      await mineAnvilResilient(anvil, { reenableAutomine: true })
      // State changed → re-prime check_approval for approval calldata (UI gate).
      await warmCheckApprovalOnBackend({
        walletAddress: WALLET,
        token: DAI.address,
        amount: PERMIT2_E2E_AMOUNT_RAW,
        expectApprovalTx: true,
        failClosed: true,
      })
    })

    test.afterEach(async () => {
      await setAnvilAutomine(true)
      await stabilizeAnvilBeforeSnapshot(ANVIL_RPC)
    })

    test('swaps after completing full permit2 approval process', async ({ page, anvil }) => {
      const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

      await gotoPermit2SwapPage(page, DAI_TO_USDT_PATH, anvil)
      // Listen before amount entry so check_approval from the form cannot be missed.
      const checkApprovalWait = beginWaitForPermit2ApprovalCheck(page)
      await fillSwapInputAmount(page, '0.01', { waitForQuote: true })

      const tokenAllowanceBefore = await getTokenAllowanceForPermit2OnAnvil(ANVIL_RPC, WALLET, DAI_ADDRESS)
      const permit2AllowanceBefore = await getPermit2AllowanceOnAnvil(ANVIL_RPC, WALLET, DAI_ADDRESS)
      expect(tokenAllowanceBefore).toBe(0n)
      expect(permit2AllowanceBefore.amount).toBe(0n)

      await openPermit2ApprovalReviewFromForm(page, { checkApprovalWait })
      await ensureSwapWalletProviderPatched(page)
      // Production sealing: ReadyTransactionMiner (automine). Sign path still syncs Anvil tip vs permit expiry.
      await confirmPermit2SwapReview(page, anvil, { walletRpcMonitor, mineMode: 'automine' })

      await expectSwapFormReadyAfterSuccess(page, anvil, { walletRpcMonitor })

      const tokenAllowance = await getTokenAllowanceForPermit2OnAnvil(ANVIL_RPC, WALLET, DAI_ADDRESS)
      expect(tokenAllowance).toBe(PERMIT2_E2E_MAX_UINT256)
      expect(tokenAllowance.toString()).toBe(MaxUint256.toString())

      const permit2Allowance = await getPermit2AllowanceOnAnvil(ANVIL_RPC, WALLET, DAI_ADDRESS)
      expect(permit2Allowance.amount).toBe(PERMIT2_E2E_MAX_UINT160)
      expect(permit2Allowance.amount.toString()).toBe(MaxUint160.toString())
    })
  })

  test('swaps when user has already approved token and permit2', async ({ page, anvil }) => {
    await advanceAnvilBlockTimestamp()
    await setMaxTokenAllowanceForPermit2OnAnvil(ANVIL_RPC, WALLET, DAI_ADDRESS)
    await setPermit2AllowanceOnAnvil(ANVIL_RPC, WALLET, DAI_ADDRESS)
    await mineAnvilResilient(anvil)
    await warmCheckApprovalOnBackend({
      walletAddress: WALLET,
      token: DAI.address,
      amount: PERMIT2_E2E_AMOUNT_RAW,
      expectApprovalTx: false,
      failClosed: true,
    })

    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

    await gotoPermit2SwapPage(page, DAI_TO_USDT_PATH, anvil)
    await fillSwapInputAmount(page, '0.01', { waitForQuote: true })
    await openPermit2PreApprovedReviewFromForm(page)
    await confirmPermit2SwapReview(page, anvil, { walletRpcMonitor, mineMode: 'automine' })

    await expectSwapFormReadyAfterSuccess(page, anvil, { walletRpcMonitor })
  })
})
