import type { Page } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import type { SwapWalletRpcMonitor } from 'playwright/fixtures/walletRpcMonitor'
import { SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  waitForCheckApprovalOk,
  waitForPermit2ApprovalFormReady,
  waitForPermit2PreApprovedFormReady,
} from 'playwright/fixtures/tradingApi'
import {
  prepareAnvilForkSwapTradingApi,
  seedE2eSwapSlippageTolerance,
} from 'playwright/utils/e2eSwapSlippage'
import { expectE2eSwapGasEthOnChain } from 'playwright/utils/e2eSwapBalance'
import {
  confirmSwapReview,
  gotoSwapPage,
  openSwapReviewFromForm,
  PERMIT2_APPROVAL_REVIEW_LABEL,
  PERMIT2_REVIEW_SUBMIT_LABEL,
  type AnvilSwapMineMode,
} from 'pages/Swap/swapExecutionE2e'

/**
 * Permit2 / classic ERC-20 swaps on Anvil fork: production slippage settings + live Trading API (no simulation).
 * Relies on {@link gotoSwapPage} default (`enableUniswapX: false`) + CLASSIC quote pin in
 * {@link prepareAnvilForkSwapTradingApi} so DUTCH_V2 local fill cannot steal the classic toast path.
 */
async function preparePermit2SwapE2e(page: Page): Promise<void> {
  await seedE2eSwapSlippageTolerance(page)
  await prepareAnvilForkSwapTradingApi(page)
}

/**
 * ERC-20 input swaps (DAI→USDT): production UI highlights the input token balance, not `9,998.00 ETH`.
 * Gas ETH is asserted on-chain; UI ETH label is not required.
 */
export async function gotoPermit2SwapPage(
  page: Page,
  swapPath: string,
  anvil: ExtendedAnvilClient,
): Promise<void> {
  await preparePermit2SwapE2e(page)
  await gotoSwapPage(page, swapPath, anvil, { requireEthBalanceText: false })
  await expectE2eSwapGasEthOnChain(anvil)
}

/**
 * Permit2 review confirm: production labels progress `Approve and swap` → `Sign and swap` → `Swap`.
 * Default sealing is Anvil automine (production). Pass `mineMode: 'manual'` only when asserting
 * intermediate pending screens (Cypress `automine: false` + `hardhat.mine()`).
 */
export async function confirmPermit2SwapReview(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: {
    walletRpcMonitor?: SwapWalletRpcMonitor
    mineMode?: AnvilSwapMineMode
  },
): Promise<void> {
  await confirmSwapReview(page, anvil, {
    ...options,
    submitLabel: PERMIT2_REVIEW_SUBMIT_LABEL,
  })
}

/**
 * Begin waiting for POST `/v1/check_approval` **before** amount entry so the listener cannot miss
 * the production request fired by the form (pairs with {@link openPermit2ApprovalReviewFromForm}).
 */
export function beginWaitForPermit2ApprovalCheck(page: Page, timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS): Promise<void> {
  return waitForCheckApprovalOk(page, timeoutMs, { requireApprovalTx: true })
}

/**
 * Open Permit2 review when ERC-20 → Permit2 approval is required (`Approve and swap`).
 *
 * After backend `warmCheckApprovalOnBackend`, race the live POST `/v1/check_approval` (approval tx)
 * against the in-app diagnostic gate. Prefer starting {@link beginWaitForPermit2ApprovalCheck}
 * before `fillSwapInputAmount` so the network wait cannot miss the in-flight request.
 */
export async function openPermit2ApprovalReviewFromForm(
  page: Page,
  options?: {
    /** From {@link beginWaitForPermit2ApprovalCheck} started before amount entry. */
    checkApprovalWait?: Promise<void>
  },
): Promise<void> {
  const timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS
  const formReady = waitForPermit2ApprovalFormReady(page, timeoutMs)
  const checkApproval =
    options?.checkApprovalWait ??
    waitForCheckApprovalOk(page, timeoutMs, { requireApprovalTx: true })

  const checkApprovalAccelerator = checkApproval
    .then(async () => {
      await waitForPermit2ApprovalFormReady(page, Math.min(10_000, timeoutMs))
    })
    .catch(() => undefined)

  await Promise.race([formReady, checkApprovalAccelerator])
  await formReady
  await openSwapReviewFromForm(page, {
    submitLabel: PERMIT2_APPROVAL_REVIEW_LABEL,
  })
}

/** Open Permit2 review when token + Permit2 allowances are already on-chain. */
export async function openPermit2PreApprovedReviewFromForm(page: Page): Promise<void> {
  await waitForPermit2PreApprovedFormReady(page, SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS)
  await openSwapReviewFromForm(page)
}
