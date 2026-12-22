import { expect, type Page } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import {
  type SwapWalletRpcMethod,
  type SwapWalletRpcMonitor,
  ensureSwapWalletProviderPatched,
  installSwapWalletRpcMonitor,
  readSwapE2eDiagnosticsFromPage,
} from 'playwright/fixtures/walletRpcMonitor'
import { readE2eTraceSnapshotFromPage } from 'playwright/utils/e2eIssueTraceSnapshot'
import { E2E_PERMIT2_ALLOWANCE_EXPIRED_SELECTOR, E2E_V3_TOO_LITTLE_RECEIVED_SELECTOR } from 'utilities/src/e2e/swapForkSlippage'
import { parseEther, getAddress, type Address } from 'viem'
import {
  E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS,
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
  SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS,
  SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { waitForPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import {
  beginWaitForTradingQuote,
  readSwapApprovalDiagnosticFromPage,
  waitForPermit2PreApprovedFormReady,
} from 'playwright/fixtures/tradingApi'
import { advanceAnvilBlockTimestamp, mineAnvilResilient } from 'playwright/utils/anvilMineResilient'
import { setAnvilAutomine } from 'playwright/utils/anvilAutomine'
import { domClick } from 'playwright/utils/domClick'
import { readSwapFormForensicsFromPage } from 'playwright/utils/swapFormForensics'
import { expectE2eSwapEthBalanceVisible } from 'playwright/utils/e2eSwapBalance'
import { swapPathShowsNativeEthInputBalance } from 'pages/Swap/swapPathShowsNativeEthInputBalance'
import {
  formatAnvilSwapTxInspection,
  inspectLatestAnvilSwapTxReceipts,
} from 'playwright/utils/e2eAnvilSwapTxReceipt'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import type { SwapE2eDiagnosticEvent } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import { recordE2eIssueViaPlaywright } from 'playwright/utils/playwrightE2eIssue'
import {
  buildSwapConfirmedToastMissingE2eContext,
  buildSwapFormForensicsE2eContext,
  formatSwapFormForensicsForError,
  SWAP_E2E_PIPELINE_ISSUE_CODES,
} from 'utilities/src/e2e/swapForensics'
import { LiquidityE2eIssueCode } from 'utilities/src/e2e/liquidityForensics'
import {
  expectWalletAutoConnected,
  withPlaywrightVisitCacheBust,
} from 'playwright/utils/walletAutoConnect'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { DEFAULT_TXN_DISMISS_MS } from 'constants/misc'

/** Review CTA: prefer stable test id; fall back to accessible name when Tamagui omits host id. */
function swapReviewButton(page: Page) {
  return page
    .getByTestId(TestID.ReviewSwap)
    .or(page.getByRole('button', { name: /^(Review|Approve and swap|Sign and swap|Wrap|Unwrap)$/i }))
}

/** Swap review sheet shell open (`TestID.SwapReviewModal` + `data-state="open"`). */
async function isSwapReviewModalShellOpen(page: Page): Promise<boolean> {
  return page
    .locator(`[data-testid="${TestID.SwapReviewModal}"][data-state="open"]`)
    .first()
    .isVisible()
    .catch(() => false)
}

/** Dismiss form-layer warning modals (token / bridge / low-balance). Returns true when a modal was acted on. */
async function dismissVisibleSwapFormWarnings(page: Page): Promise<boolean> {
  const confirm = page.getByTestId(TestID.Confirm)
  if (await confirm.isVisible().catch(() => false)) {
    await domClick(confirm)
    return true
  }
  const continueButton = page.getByRole('button', { name: /^Continue$/i })
  if (await continueButton.isVisible().catch(() => false)) {
    await domClick(continueButton)
    return true
  }
  const acceptButton = page.getByRole('button', { name: /^Accept$/i })
  if (await acceptButton.isVisible().catch(() => false)) {
    await acceptButton.click()
    return true
  }
  return false
}

/** Click enabled form Review CTA (`prepareSwap` entry). */
async function clickEnabledSwapFormReviewButton(page: Page, formCta: RegExp): Promise<void> {
  const review = swapReviewButton(page).first()
  await expect(review).toBeVisible({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await expect(review).toHaveText(formCta, { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await expect(review).toBeEnabled({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await domClick(review)
}

/** Open swap review sheet (`TestID.SwapReviewModal` with `data-state="open"`). */
function openSwapReviewModal(page: Page) {
  return page.locator(`[data-testid="${TestID.SwapReviewModal}"][data-state="open"]`)
}

/** Review modal submit CTA — scoped to open review sheet (not form/nav). */
function swapConfirmButton(page: Page) {
  const modal = openSwapReviewModal(page)
  return modal
    .getByTestId(TestID.Swap)
    .or(
      modal.getByRole('button', {
        name: /^(Swap|Approve and swap|Sign and swap|Wrap|Unwrap|Finalizing quote)$/i,
      }),
    )
}

function visibleSwapConfirmButton(page: Page) {
  return swapConfirmButton(page).locator('visible=true').first()
}

/** Swap review sheet/dialog open state. */
async function isSwapReviewModalOpen(page: Page): Promise<boolean> {
  const modal = openSwapReviewModal(page)
  return modal
    .getByTestId(TestID.Swap)
    .first()
    .isVisible()
    .catch(() => false)
}

/** Form → review → submit (Errors / legacy specs). */
export async function clickSwapReviewAndConfirm(page: Page): Promise<void> {
  const review = swapReviewButton(page).first()
  await expect(review).toBeVisible({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await domClick(review)
  const confirm = visibleSwapConfirmButton(page)
  await expect(confirm).toBeVisible({ timeout: SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS })
  await domClick(confirm)
}

/** Form step: click Review CTA only (no review-modal submit wait). */
export async function clickSwapReviewFromForm(page: Page): Promise<void> {
  const review = swapReviewButton(page).first()
  await expect(review).toBeVisible({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await expect(review).toBeEnabled({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await domClick(review)
}

type GotoSwapPageOptions = {
  requireEthBalanceText?: boolean
  /**
   * Opt-in for UniswapX stub / live-fill suites only.
   * Default **false**: force UniswapX off so classic Permit2 / SwapExecution closed loops
   * are not hijacked by DUTCH_V2 + local Anvil filler when `UNISWAPX_E2E_LIVE_FILL` is on
   * (warm stack default). That path fills orders without the classic Confirmed "Swapped"
   * ActivityPopup that Permit2 E2E asserts.
   */
  enableUniswapX?: boolean
}

function withSwapExecutionHarnessQuery(
  path: string,
  options?: Pick<GotoSwapPageOptions, 'enableUniswapX'>,
): string {
  // Production closed loop: disable silent PlaywrightMockWalletAutoConnect; connect via modal.
  const withNoEager = withEagerlyConnectDisabled(path)
  const [pathname, search = ''] = withNoEager.split('?')
  const params = new URLSearchParams(search)
  const uniswapXFlag = getFeatureFlagName(FeatureFlags.UniswapX)
  const enableUniswapX = options?.enableUniswapX === true
  const offFlags = [
    getFeatureFlagName(FeatureFlags.EmbeddedWallet),
    getFeatureFlagName(FeatureFlags.SmartWallet),
    getFeatureFlagName(FeatureFlags.BatchedSwaps),
    getFeatureFlagName(FeatureFlags.ServiceBasedSwapTransactionInfo),
    // Classic suites: pin UniswapX off (do not inherit live-fill env / Statsig defaults).
    ...(enableUniswapX ? [] : [uniswapXFlag]),
  ]
  const existingOff = (params.get('featureFlagOverrideOff') ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .filter((flag) => (enableUniswapX ? flag !== uniswapXFlag : true))
  params.set('featureFlagOverrideOff', [...new Set([...existingOff, ...offFlags])].join(','))
  // UniswapX suites only: gate on so protocols include UNISWAPX_V2 / DUTCH_V2.
  if (enableUniswapX) {
    const existingOn = (params.get('featureFlagOverride') ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
    params.set('featureFlagOverride', [...new Set([...existingOn, uniswapXFlag])].join(','))
  } else {
    const existingOn = (params.get('featureFlagOverride') ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .filter((flag) => flag !== uniswapXFlag)
    if (existingOn.length > 0) {
      params.set('featureFlagOverride', existingOn.join(','))
    } else {
      params.delete('featureFlagOverride')
    }
  }
  if (!params.has('lng')) {
    params.set('lng', 'en-US')
  }
  const qs = params.toString()
  return qs ? `${pathname}?${qs}` : pathname
}

/** Anvil fixture funds the mock wallet before each test. */
export async function gotoSwapPage(
  page: Page,
  swapPath: string,
  anvil: ExtendedAnvilClient,
  options?: GotoSwapPageOptions,
): Promise<void> {
  // Poll readiness after prior-spec webpack recompile (same as walletAutoConnect).
  await waitForPlaywrightE2eStackReady(page, E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS)
  // Post-prepare native band (~9998 ETH) — same invariant as `ensureAnvilTestWalletsPrepared`.
  await expect
    .poll(async () => anvil.getBalance({ address: TEST_WALLET_ADDRESS }))
    .toBeGreaterThanOrEqual(parseEther('9997.9'))

  await page.goto(
    withPlaywrightVisitCacheBust(
      withSwapExecutionHarnessQuery(swapPath, { enableUniswapX: options?.enableUniswapX }),
    ),
    {
      waitUntil: 'domcontentloaded',
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    },
  )
  await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
  await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  await expectWalletAutoConnected(page, { timeoutMs: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  await ensureSwapWalletProviderPatched(page)
  // Production form shows the *input* token balance. Match live Anvil + TokenNonTx formatting.
  const requireEthBalanceText =
    options?.requireEthBalanceText ?? swapPathShowsNativeEthInputBalance(swapPath)
  if (requireEthBalanceText) {
    await expectE2eSwapEthBalanceVisible(page, anvil, {
      timeoutMs: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  }
}

function swapFormQuoteTokenMatchFromPage(page: Page): {
  tokenIn?: string
  tokenOut?: string
  excludeUsdSpot: boolean
  type: string
} {
  try {
    const url = new URL(page.url())
    const tokenIn = url.searchParams.get('inputCurrency') ?? undefined
    const tokenOut = url.searchParams.get('outputCurrency') ?? undefined
    return {
      ...(tokenIn ? { tokenIn } : {}),
      ...(tokenOut ? { tokenOut } : {}),
      excludeUsdSpot: true,
      type: 'EXACT_INPUT',
    }
  } catch {
    return { excludeUsdSpot: true, type: 'EXACT_INPUT' }
  }
}

export async function fillSwapInputAmount(
  page: Page,
  amount: string,
  options?: { waitForQuote?: boolean },
): Promise<void> {
  const waitForQuote = options?.waitForQuote ?? true
  const input = page.getByTestId(TestID.AmountInputIn)
  await input.click()
  if (!waitForQuote) {
    await input.fill(amount)
    return
  }

  const quoteMatch = swapFormQuoteTokenMatchFromPage(page)
  const quoteResponsePromise = beginWaitForTradingQuote(
    page,
    SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
    quoteMatch,
  ).catch(() => null)
  await input.fill(amount)
  await nudgeSwapInputAmountForQuoteRefetch(input, amount)
  await waitForSwapFormTradeQuoteReady(page, quoteResponsePromise)
  await waitForSwapFormReviewCta(page, FORM_STEP_CTA_LABEL)
}

/** Debounced quote may not fire on a single fill; nudge amount like production review refetch. */
async function nudgeSwapInputAmountForQuoteRefetch(
  input: ReturnType<Page['getByTestId']>,
  amount: string,
): Promise<void> {
  const current = amount.trim()
  if (current.length === 0) {
    return
  }
  const [whole, frac = ''] = current.split('.')
  const nudged =
    frac.length > 0 && frac.endsWith('0') ? `${whole}.${frac.slice(0, -1)}1` : `${current}0`
  // Diary (BatchedSwapExecution 20260804-044323): second fill hung on "enabled and editable"
  // after nudge left value="100". Wait for actionability between fills so a mid-update
  // Tamagui readOnly/disabled flicker cannot stall the runner for the full test budget.
  await expect(input).toBeEditable()
  await input.fill(nudged)
  await expect(input).toBeEditable()
  await input.fill(current)
}

/** Wait for routed trade on the form — output must populate (HTTP 200 alone is not enough). */
async function waitForSwapFormTradeQuoteReady(
  page: Page,
  quoteResponsePromise: Promise<import('@playwright/test').Response | null>,
): Promise<void> {
  const output = page.getByTestId(TestID.AmountInputOut)
  try {
    await expect
      .poll(
        async () => {
          const outputValue = (await output.inputValue().catch(() => '')).trim()
          return outputValue !== '' && outputValue !== '0'
        },
        { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS },
      )
      .toBe(true)
  } catch (error) {
    const response = await quoteResponsePromise.catch(() => null)
    let quoteHint = ''
    if (response) {
      const body = await response.text().catch(() => '')
      quoteHint = ` lastQuoteStatus=${response.status()} body=${body.slice(0, 400)}`
    }
    throw new Error(
      `Swap form quote output not ready within ${SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS}ms.${quoteHint}`,
      { cause: error instanceof Error ? error : undefined },
    )
  }
}

const REVIEW_SUBMIT_LABEL = /^(Approve and swap|Sign and swap|Swap|Wrap|Unwrap)$/i
/** Permit2 full approval flow: review must show ERC-20 approve CTA before confirm (Cypress parity). */
export const PERMIT2_APPROVAL_REVIEW_LABEL = /^Approve and swap$/i
/** Permit2 review confirm steps after modal is open. */
export const PERMIT2_REVIEW_SUBMIT_LABEL = /^(Approve and swap|Sign and swap|Swap)$/i
/** Production form CTA before review modal opens (classic swap vs wrap/unwrap). */
const FORM_STEP_CTA_LABEL = /^(Review|Wrap|Unwrap)$/i

/**
 * Production review gate: accept refreshed quote when shown; only wait on quote API when output is still empty.
 * Avoids blocking the Permit2 pipeline on a POST /v1/quote that will not fire while a quote is already valid.
 */
async function ensureReviewTradeQuoteReady(page: Page): Promise<void> {
  await acceptUpdatedQuoteOnReviewIfShown(page)
  const output = page.getByTestId(TestID.AmountInputOut)
  const outputValue = (await output.inputValue().catch(() => '')).trim()
  if (outputValue !== '') {
    return
  }
  const submit = visibleSwapConfirmButton(page)
  const finalizingQuote = await submit.getByText(/Finalizing quote/i).isVisible().catch(() => false)
  if (!finalizingQuote) {
    return
  }
  await expect(output).not.toHaveValue('', { timeout: SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS })
  await acceptUpdatedQuoteOnReviewIfShown(page)
}

/** Review 打开后若报价刷新，须先点 Accept 才能启用 Approve and swap / Swap。 */
async function acceptUpdatedQuoteOnReviewIfShown(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const acceptButton = page.getByRole('button', { name: /^Accept$/i })
    if (await acceptButton.isVisible().catch(() => false)) {
      await acceptButton.click()
      continue
    }
    // AcceptNewQuoteRow uses TouchableArea (not role=button).
    const acceptLabel = page.getByText(/^Accept$/i)
    if (await acceptLabel.isVisible().catch(() => false)) {
      await acceptLabel.click()
      continue
    }
    break
  }
}

/** Review warning modal (`SwapReviewWarningModal`): acknowledge before wallet RPC can proceed. */
async function acknowledgeSwapReviewWarningIfOpen(page: Page): Promise<void> {
  const confirm = page.getByTestId(TestID.Confirm)
  if (await confirm.isVisible().catch(() => false)) {
    await domClick(confirm)
  }
}

/** Review 模态主按钮：Accept + gas/swap 请求就绪后才可点。 */
async function recordSwapReviewCtaIssueFromPage(page: Page, label: RegExp, submitText: string): Promise<void> {
  await page
    .evaluate(
      ({ reviewCtaUnavailableCode, approvalCtaMismatchCode, message, labelSource, submitText: text }) => {
        const diagnostic =
          typeof window.__playwrightReadSwapApprovalDiagnostic__ === 'function' ?
            window.__playwrightReadSwapApprovalDiagnostic__()
          : null
        const code =
          diagnostic?.mismatch ? approvalCtaMismatchCode : reviewCtaUnavailableCode
        window.__playwrightRecordE2eIssue__?.({
          severity: 'error',
          code,
          message: diagnostic?.mismatch ?
            `Review CTA mismatch: got ${diagnostic.reviewCtaText} expected ${diagnostic.expectedReviewCta}`
          : message,
          context: {
            submitText: text,
            label: labelSource,
            ...(diagnostic ? { swapApprovalDiagnostic: diagnostic } : {}),
          },
        })
      },
      {
        reviewCtaUnavailableCode: SWAP_E2E_PIPELINE_ISSUE_CODES.REVIEW_CTA_UNAVAILABLE,
        approvalCtaMismatchCode: SWAP_E2E_PIPELINE_ISSUE_CODES.APPROVAL_CTA_MISMATCH,
        message: `Review submit CTA did not match ${label}`,
        labelSource: label.source,
        submitText,
      },
    )
    .catch(() => undefined)
}

async function waitForReviewSubmitReady(page: Page, label: RegExp): Promise<void> {
  const submit = visibleSwapConfirmButton(page)
  try {
    await expect
      .poll(
        async () => {
          await acceptUpdatedQuoteOnReviewIfShown(page)
          const text = (await submit.textContent().catch(() => null)) ?? ''
          const enabled = await submit.isEnabled().catch(() => false)
          if (enabled && label.test(text) && !/Finalizing quote/i.test(text) && !/pending/i.test(text)) {
            return true
          }
          // Permit2: stale approval calldata in context is enough once CTA leaves loading state.
          if (PERMIT2_APPROVAL_REVIEW_LABEL.test(label.source)) {
            const diagnostic = await readSwapApprovalDiagnosticFromPage(page)
            if (
              diagnostic?.hasApproveTxInContext &&
              enabled &&
              PERMIT2_APPROVAL_REVIEW_LABEL.test(text)
            ) {
              return true
            }
          }
          return false
        },
        { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS },
      )
      .toBe(true)
  } catch {
    const text = (await submit.textContent().catch(() => null)) ?? ''
    const enabled = await submit.isEnabled().catch(() => false)
    await recordSwapReviewCtaIssueFromPage(page, label, text)
    throw new Error(
      [
        `Review submit not ready: enabled=${enabled} text=${JSON.stringify(text)} label=${label}`,
        formatSwapFormForensicsForError(await readSwapFormForensicsFromPage(page)),
      ].join('\n'),
    )
  }
}

/** Dismiss token/bridge/low-balance warnings until review submit (`TestID.Swap`) is visible. */
async function dismissSwapWarningModalsUntilReview(page: Page, formCta: RegExp): Promise<void> {
  try {
    await expect
      .poll(
        async () => {
          if (await visibleSwapConfirmButton(page).isVisible().catch(() => false)) {
            return true
          }
          if (await dismissVisibleSwapFormWarnings(page)) {
            return false
          }
          if (await isSwapReviewModalShellOpen(page)) {
            return false
          }
          const forensics = await readSwapFormForensicsFromPage(page)
          const text = forensics.actionableReviewButtonText ?? forensics.reviewButtonText ?? ''
          if (formCta.test(text.trim()) && forensics.reviewButtonEnabled !== false) {
            const review = swapReviewButton(page).first()
            if (await review.isEnabled().catch(() => false)) {
              await domClick(review)
            }
          }
          return false
        },
        { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS },
      )
      .toBe(true)
  } catch {
    const forensics = await readSwapFormForensicsFromPage(page)
    await recordE2eIssueViaPlaywright(page, {
      severity: 'error',
      code: SWAP_E2E_PIPELINE_ISSUE_CODES.PIPELINE_TIMEOUT,
      message: 'Review modal did not open after form Review click',
      context: buildSwapFormForensicsE2eContext(forensics),
    })
    throw new Error(
      [
        `Review modal did not open within ${SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS}ms.`,
        formatSwapFormForensicsForError(forensics),
      ].join('\n'),
    )
  }
}

/** Wait until form CTA is actionable (not Connect wallet / Finalizing quote). */
async function waitForSwapFormReviewCta(page: Page, formCta: RegExp): Promise<void> {
  try {
    await expect
      .poll(
        async () => {
          const forensics = await readSwapFormForensicsFromPage(page)
          if (!forensics.reviewSwapTestIdVisible && !forensics.reviewRoleMatchVisible) {
            return false
          }
          const text = forensics.actionableReviewButtonText ?? forensics.reviewButtonText ?? ''
          if (/Connect wallet|Log in/i.test(text)) {
            return false
          }
          if (/Finalizing quote/i.test(text)) {
            return false
          }
          if (!formCta.test(text.trim())) {
            return false
          }
          const review = swapReviewButton(page).first()
          return review.isEnabled().catch(() => false)
        },
        { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS },
      )
      .toBe(true)
  } catch {
    const forensics = await readSwapFormForensicsFromPage(page)
    await recordE2eIssueViaPlaywright(page, {
      severity: 'error',
      code: SWAP_E2E_PIPELINE_ISSUE_CODES.REVIEW_CTA_UNAVAILABLE,
      message: 'Swap form Review CTA did not become actionable',
      context: buildSwapFormForensicsE2eContext(forensics),
    })
    throw new Error(
      [
        `Swap form Review CTA not ready within ${SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS}ms.`,
        formatSwapFormForensicsForError(forensics),
      ].join('\n'),
    )
  }
}

/** Form step: primary CTA (Review / Wrap / Unwrap), then open the review modal. */
export async function openSwapReviewFromForm(
  page: Page,
  options?: {
    submitLabel?: RegExp
    expectFormCta?: RegExp
  },
): Promise<void> {
  const formCta = options?.expectFormCta ?? FORM_STEP_CTA_LABEL
  const submitLabel = options?.submitLabel ?? REVIEW_SUBMIT_LABEL

  await waitForSwapFormReviewCta(page, formCta)

  await clickEnabledSwapFormReviewButton(page, formCta)
  await dismissSwapWarningModalsUntilReview(page, formCta)

  const confirm = visibleSwapConfirmButton(page)
  await expect(confirm).toBeVisible({ timeout: SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS })
  await expect(confirm).not.toHaveText(/Finalizing quote/i, {
    timeout: SWAP_E2E_REVIEW_CONFIRM_VISIBLE_TIMEOUT_MS,
  })
  await waitForReviewSubmitReady(page, submitLabel)
}

/**
 * Confirm an already-open review modal with automine off, leaving the wallet tx pending.
 * Caller must `evm_increaseTime` / mine (or re-enable automine) afterward.
 *
 * Do not abort `/v1/quote` before click: freeze-before-click races with review validity
 * (`newTradeRequiresAcceptance` / missing txRequests) and can no-op the Swap CTA.
 * Production WEB-3854 already sets `isSubmitting` via flushSync before quote refresh can
 * interrupt the saga. Retry like `confirmSwapReview` until wallet RPC appears.
 */
export async function submitOpenSwapReviewLeavePending(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: {
    submitLabel?: RegExp
    walletRpcMonitor?: SwapWalletRpcMonitor
  },
): Promise<SwapWalletRpcMonitor> {
  const walletRpcMonitor = options?.walletRpcMonitor ?? await installSwapWalletRpcMonitor(page)
  const label = options?.submitLabel ?? REVIEW_SUBMIT_LABEL
  await setAnvilAutomine(false)
  await ensureSwapWalletProviderPatched(page)

  const rpcCountBefore = walletRpcMonitor.methods.length
  const maxSteps = 4
  const perAttemptMs = Math.ceil(SWAP_WALLET_RPC_WAIT_MS / maxSteps)

  for (let step = 0; step < maxSteps; step++) {
    await waitForReviewSubmitReady(page, label)
    const submit = visibleSwapConfirmButton(page)
    await domClick(submit)
    await acknowledgeSwapReviewWarningIfOpen(page)

    try {
      await walletRpcMonitor.waitForWalletActivity(anvil, TEST_WALLET_ADDRESS, perAttemptMs)
      return walletRpcMonitor
    } catch {
      const confirmInWallet = await page.getByText(/Confirm in wallet/i).isVisible().catch(() => false)
      const submitting = await page.getByText(/Submitting swap/i).isVisible().catch(() => false)
      if (confirmInWallet || submitting) {
        // Click landed; keep waiting for wallet RPC for the remaining budget.
        const remainingMs = Math.max(perAttemptMs, SWAP_WALLET_RPC_WAIT_MS - perAttemptMs * (step + 1))
        try {
          await walletRpcMonitor.waitForWalletActivity(anvil, TEST_WALLET_ADDRESS, remainingMs)
          return walletRpcMonitor
        } catch {
          break
        }
      }
      // CTA still idle (e.g. quote refresh flipped validity mid-click) — retry.
    }
  }

  const diagnostics = await readSwapE2eDiagnosticsFromPage(page)
  const rpcMethods = walletRpcMonitor.methods.slice(rpcCountBefore)
  throw new Error(
    `Review submit did not reach wallet RPC within ${SWAP_WALLET_RPC_WAIT_MS}ms (pending-deadline path).\n${formatSwapPipelineDebug(rpcMethods, diagnostics)}`,
  )
}

/**
 * Production interface wrap/unwrap: form CTA executes directly (prepareSwapService INTERFACE_WRAP).
 * No review modal — Confirmed ActivityPopup title is "Wrapped" / "Unwrapped" (`parseLocal`).
 */
export async function confirmInterfaceWrapFromForm(
  page: Page,
  anvil: ExtendedAnvilClient,
  options: { formCta: RegExp; walletRpcMonitor?: SwapWalletRpcMonitor },
): Promise<void> {
  const walletRpcMonitor = options.walletRpcMonitor ?? await installSwapWalletRpcMonitor(page)
  const formButton = swapReviewButton(page).first()
  await expect(formButton).toHaveText(options.formCta, { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await ensureSwapWalletProviderPatched(page)
  const rpcCountBefore = walletRpcMonitor.methods.length
  swapConfirmedActivityToastSeen = false

  const confirmedToastWatch = startConfirmedActivityToastWatch(page)

  // Align with confirmSwapReview: wrap txRequest can lag after fill; retry until wallet RPC.
  const maxSteps = 4
  const perAttemptMs = Math.ceil(SWAP_WALLET_RPC_WAIT_MS / maxSteps)
  let reachedWallet = false
  for (let step = 0; step < maxSteps; step++) {
    await expect(formButton).toBeEnabled({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
    const rpcBeforeClick = walletRpcMonitor.methods.length
    await domClick(formButton)
    try {
      await walletRpcMonitor.waitForWalletActivity(
        anvil,
        TEST_WALLET_ADDRESS,
        perAttemptMs,
      )
      reachedWallet = true
      break
    } catch {
      if (walletRpcMonitor.methods.length > rpcBeforeClick) {
        reachedWallet = true
        break
      }
    }
  }

  if (!reachedWallet && walletRpcMonitor.methods.length <= rpcCountBefore) {
    const diagnostics = await readSwapE2eDiagnosticsFromPage(page)
    const rpcMethods = walletRpcMonitor.methods.slice(rpcCountBefore)
    throw new Error(
      `Interface wrap did not reach wallet RPC within ${SWAP_WALLET_RPC_WAIT_MS}ms.\n${formatSwapPipelineDebug(rpcMethods, diagnostics)}`,
    )
  }

  await confirmedToastWatch
  await expectSwapFormReadyAfterSuccess(page, anvil, { walletRpcMonitor })
}

/** Production success: review closed and swap form reset. */
async function isSwapFormReadyAfterSuccess(page: Page): Promise<boolean> {
  if (await isSwapReviewModalOpen(page)) {
    return false
  }
  const input = page.getByTestId(TestID.AmountInputIn)
  if (!(await input.isVisible().catch(() => false))) {
    return false
  }
  const inputValue = await input.inputValue().catch(() => null)
  return inputValue === ''
}

/**
 * Set when Confirmed ActivityPopup is observed during {@link confirmSwapReview} /
 * {@link confirmInterfaceWrapFromForm} (titles from `parseLocal`: Swapped / Wrapped / Unwrapped).
 */
let swapConfirmedActivityToastSeen = false

/** Production ActivityPopup titles for swap/wrap success closed loop (`parseLocal` / pending→confirmed). */
const CONFIRMED_ACTIVITY_POPUP_TITLE = /^(Swapped|Wrapped|Unwrapped)$/i

/** Whether Confirmed ActivityPopup was latched in the latest confirm helper attempt. */
export function wasSwapConfirmedActivityToastSeen(): boolean {
  return swapConfirmedActivityToastSeen
}

/** Optional transient success copy (popup / legacy pending modal). */
async function isSwapSuccessUiVisible(page: Page): Promise<boolean> {
  if (await page.getByText(/Swap success!/i).isVisible().catch(() => false)) {
    return true
  }
  const pendingTitle = page.getByTestId(TestID.PendingModalContentTitle)
  if (await pendingTitle.filter({ hasText: /Swap success!/i }).isVisible().catch(() => false)) {
    return true
  }
  // Production Interface activity toast (`parseLocal`: Swapped / Wrapped / Unwrapped).
  // Use `.first()` — Sonner can briefly show remounted pending+confirmed hosts for the same hash.
  const activityTitle = page
    .getByTestId(TestID.ActivityPopup)
    .getByText(CONFIRMED_ACTIVITY_POPUP_TITLE)
    .first()
  if (await activityTitle.isVisible().catch(() => false)) {
    return true
  }
  return false
}

/** Observe success UI and latch Confirmed toast (ephemeral — {@link DEFAULT_TXN_DISMISS_MS}). */
async function noteSwapSuccessUi(page: Page): Promise<boolean> {
  if (await latchConfirmedToastFromPipelineDiagnostics(page)) {
    return true
  }
  const visible = await isSwapSuccessUiVisible(page)
  if (visible) {
    swapConfirmedActivityToastSeen = true
  }
  return visible
}

async function isProductionSwapSuccessState(
  page: Page,
  options?: { walletRpcMonitor?: SwapWalletRpcMonitor },
): Promise<boolean> {
  // Visible Confirmed toast / legacy success copy — full production success even if form still closing.
  if (await isSwapSuccessUiVisible(page)) {
    swapConfirmedActivityToastSeen = true
    return true
  }
  await latchConfirmedToastFromPipelineDiagnostics(page)

  // Diagnostic latch alone is not success — wait for review close + form reset (Permit2 multi-step).
  if (swapConfirmedActivityToastSeen && (await isSwapFormReadyAfterSuccess(page))) {
    const onchainFailure = await readOnChainSwapFailureMessage(page, options?.walletRpcMonitor)
    return !onchainFailure
  }

  if (await isSwapFormReadyAfterSuccess(page)) {
    const onchainFailure = await readOnChainSwapFailureMessage(page, options?.walletRpcMonitor)
    if (onchainFailure) {
      return false
    }
    // Form reset is production terminal UI after confirm. Re-latch from finalize / TTS if the
    // Confirmed ActivityPopup already auto-dismissed (DEFAULT_TXN_DISMISS_MS) — do not poll forever.
    if (await latchConfirmedToastFromPipelineDiagnostics(page)) {
      return true
    }
    return false
  }

  if (
    options?.walletRpcMonitor &&
    (await walletSingleSendPipelineTerminalOnAnvil(options.walletRpcMonitor))
  ) {
    if (await isSwapReviewModalShellOpen(page)) {
      return false
    }
    if (await readOnChainSwapFailureMessage(page, options.walletRpcMonitor)) {
      return false
    }
    await latchConfirmedToastFromPipelineDiagnostics(page)
    return swapConfirmedActivityToastSeen
  }

  return false
}

/**
 * Cypress parity（permit2.test.ts）+ mainnet Pending (`swap.submitted` while confirming).
 * Returns true when swap reached a terminal success UI state.
 *
 * Under `automine` (production default), never call `evm_mine` — Anvil seals like mainnet.
 * Under `manual`, mine explicitly (Cypress intermediate-screens).
 */
async function advancePermit2SwapProgress(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: SwapPipelineMineOptions,
): Promise<boolean> {
  const mineMode = options?.mineMode ?? 'automine'
  if (await isProductionSwapSuccessState(page, options)) {
    if (mineMode === 'manual') {
      await mineAnvilResilient(anvil)
    }
    return true
  }
  // Avoid waitForAnvilRpcIdle-bound remine when txs are already sealed.
  if (await walletPermit2PipelineTerminalOnAnvil(options?.walletRpcMonitor)) {
    return false
  }
  if (mineMode === 'automine') {
    // Production seal: wait only while the wallet still has pool txs (ReadyTransactionMiner).
    if (await walletHasPendingAnvilTxs(anvil, TEST_WALLET_ADDRESS)) {
      await awaitAnvilWalletTxInclusion(anvil, options?.walletRpcMonitor)
    }
    return false
  }
  const pendingApproval =
    (await page.getByText(/Approval pending/i).isVisible().catch(() => false)) ||
    (await page.getByText(/approvePending/i).isVisible().catch(() => false))
  if (pendingApproval) {
    await advanceAnvilBlockTimestamp(30, { dropStaleForkTxs: false })
    await mineAnvilResilient(anvil)
    return false
  }
  if (await page.getByText(/Swap pending/i).isVisible().catch(() => false)) {
    // Permit already signed — only mine; advancing block time can expire the signed allowance.
    await mineAnvilResilient(anvil)
    return false
  }
  if (await page.getByText(/Swap submitted/i).isVisible().catch(() => false)) {
    await mineAnvilResilient(anvil)
    return false
  }
  return false
}

/** True when review submit CTA is visible, enabled, and matches the expected label (not pending copy). */
async function isActionableReviewSubmit(
  page: Page,
  submitLabel: RegExp,
): Promise<{ ready: boolean; text: string; enabled: boolean }> {
  const submit = visibleSwapConfirmButton(page)
  const text = ((await submit.textContent().catch(() => null)) ?? '').trim()
  const enabled = await submit.isEnabled().catch(() => false)
  const visible = await submit.isVisible().catch(() => false)
  const ready =
    visible &&
    enabled &&
    submitLabel.test(text) &&
    !/pending|Finalizing quote|Confirm in wallet|Submitting swap/i.test(text)
  return { ready, text, enabled }
}

async function walletHasPendingAnvilTxs(anvil: ExtendedAnvilClient, walletAddress: Address): Promise<boolean> {
  const ownerAddress = getAddress(walletAddress)
  const ownerLower = ownerAddress.toLowerCase()
  const pool = await anvil.getTxpoolContent()
  const pending =
    pool.pending[ownerAddress] ??
    Object.entries(pool.pending).find(([addr]) => addr.toLowerCase() === ownerLower)?.[1]
  return pending !== undefined && Object.keys(pending).length > 0
}

async function isSwapSagaInFlight(page: Page): Promise<boolean> {
  const pendingPatterns = [
    /Approval pending/i,
    /Swap pending/i,
    /Swap submitted/i,
    /Confirm in wallet/i,
    /Submitting swap/i,
  ]
  for (const pattern of pendingPatterns) {
    if (await page.getByText(pattern).isVisible().catch(() => false)) {
      return true
    }
  }
  return false
}

/**
 * Production sealing mode for Anvil fork E2E.
 * - `automine` (default): ReadyTransactionMiner seals like mainnet — never race with `evm_mine`.
 * - `manual`: Cypress intermediate-screens (`automine: false` + explicit `hardhat.mine()`).
 */
export type AnvilSwapMineMode = 'automine' | 'manual'

type SwapPipelineMineOptions = {
  walletRpcMonitor?: SwapWalletRpcMonitor
  mineMode?: AnvilSwapMineMode
}

/**
 * Wait for Anvil automine (`ReadyTransactionMiner`) to include wallet txs — production path.
 * Never call `evm_mine` here: concurrent manual mine remounts the same hash (`nonce too low`).
 */
async function awaitAnvilWalletTxInclusion(
  anvil: ExtendedAnvilClient,
  walletRpcMonitor?: SwapWalletRpcMonitor,
  timeoutMs = 45_000,
): Promise<void> {
  const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const pending = await walletHasPendingAnvilTxs(anvil, TEST_WALLET_ADDRESS)
    const hashes = walletRpcMonitor?.sentTransactionHashes ?? []
    if (hashes.length > 0) {
      const inspections = await inspectLatestAnvilSwapTxReceipts(rpcHttpUrl, hashes)
      const allTerminal =
        inspections.length >= hashes.length &&
        inspections.every((entry) => entry.status === 'success' || entry.status === 'reverted')
      if (allTerminal && !pending) {
        return
      }
    } else if (!pending) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

/**
 * After wallet RPC: seal txs the production way (automine) or Cypress manual mine.
 * Must never mix automine + `evm_mine` for the same pending hash.
 */
async function sealAnvilAfterWalletRpcStep(
  anvil: ExtendedAnvilClient,
  mineMode: AnvilSwapMineMode,
  options?: { syncBlockTimestamp?: boolean; walletRpcMonitor?: SwapWalletRpcMonitor },
): Promise<void> {
  if (options?.syncBlockTimestamp) {
    await advanceAnvilBlockTimestamp(30, { dropStaleForkTxs: false })
  }
  if (mineMode === 'automine') {
    await awaitAnvilWalletTxInclusion(anvil, options?.walletRpcMonitor)
    return
  }
  await mineAnvilResilient(anvil)
  if (await walletHasPendingAnvilTxs(anvil, TEST_WALLET_ADDRESS)) {
    await mineAnvilResilient(anvil)
  }
}

async function mineAnvilIfWalletHasPendingTxs(
  anvil: ExtendedAnvilClient,
  mineMode: AnvilSwapMineMode = 'automine',
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<void> {
  if (mineMode === 'automine') {
    await awaitAnvilWalletTxInclusion(anvil, walletRpcMonitor)
    return
  }
  if (await walletHasPendingAnvilTxs(anvil, TEST_WALLET_ADDRESS)) {
    await mineAnvilResilient(anvil)
  }
}

async function readRevertedAnvilSwapTxFailure(
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<string | null> {
  if (!walletRpcMonitor?.sentTransactionHashes.length) {
    return null
  }
  const inspections = await inspectLatestAnvilSwapTxReceipts(
    resolveAnvilMainnetRpcHttpUrl(),
    walletRpcMonitor.sentTransactionHashes,
  )
  const reverted = [...inspections].reverse().find((entry) => entry.status === 'reverted')
  if (!reverted) {
    return null
  }
  return formatAnvilSwapTxInspection(reverted)
}

/** Permit2 terminal: ERC-20 approve + signed swap txs all mined successfully on Anvil. */
async function walletPermit2PipelineTerminalOnAnvil(
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<boolean> {
  if (!walletRpcMonitor?.sentTransactionHashes.length) {
    return false
  }
  const methods = walletRpcMonitor.methods
  const signedPermit = methods.some(
    (method) => method === 'eth_signTypedData_v4' || method === 'eth_signTypedData',
  )
  const sendTxCount = methods.filter((method) => method === 'eth_sendTransaction').length
  if (!signedPermit || sendTxCount < 2) {
    return false
  }
  const inspections = await inspectLatestAnvilSwapTxReceipts(
    resolveAnvilMainnetRpcHttpUrl(),
    walletRpcMonitor.sentTransactionHashes,
  )
  return (
    inspections.length >= sendTxCount &&
    inspections.every((entry) => entry.status === 'success')
  )
}

/** EIP-5792 / classic single-send terminal: at least one eth_sendTransaction receipt succeeded. */
async function walletSingleSendPipelineTerminalOnAnvil(
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<boolean> {
  if (!walletRpcMonitor?.sentTransactionHashes.length) {
    return false
  }
  const sendTxCount = walletRpcMonitor.methods.filter(
    (method) => method === 'eth_sendTransaction',
  ).length
  if (sendTxCount < 1) {
    return false
  }
  const inspections = await inspectLatestAnvilSwapTxReceipts(
    resolveAnvilMainnetRpcHttpUrl(),
    walletRpcMonitor.sentTransactionHashes,
  )
  return inspections.some((entry) => entry.status === 'success')
}

async function tryResolveSwapPipelineAfterOnChainSuccess(
  page: Page,
  anvil: ExtendedAnvilClient,
  walletRpcMonitor?: SwapWalletRpcMonitor,
  mineMode: AnvilSwapMineMode = 'automine',
): Promise<boolean> {
  const onChainTerminal =
    (await walletPermit2PipelineTerminalOnAnvil(walletRpcMonitor)) ||
    (await walletSingleSendPipelineTerminalOnAnvil(walletRpcMonitor))
  if (!onChainTerminal) {
    return false
  }
  if (mineMode === 'manual') {
    // Leave intermediate-screens mode: restore production automine after seal.
    await setAnvilAutomine(true)
    await mineAnvilResilient(anvil)
  }
  return isProductionSwapSuccessState(page, { walletRpcMonitor })
}

async function readOnChainSwapFailureMessage(
  page: Page,
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<string | null> {
  if (await page.getByTestId(TestID.PendingModalFailureIcon).isVisible().catch(() => false)) {
    return 'ConfirmSwapModal failure UI visible (pending-modal-failure-icon)'
  }

  const traceSnapshot = await readE2eTraceSnapshotFromPage(page)
  const onchainIssue = [...(traceSnapshot?.issues ?? [])]
    .reverse()
    .find((issue) => issue.code === 'SWAP_ONCHAIN_FAILED')
  if (onchainIssue) {
    const hash =
      typeof onchainIssue.context?.hash === 'string' ? onchainIssue.context.hash : undefined
    const proxyRoute =
      typeof onchainIssue.context?.proxyRoute === 'string' ? onchainIssue.context.proxyRoute : undefined
    const revertSelector =
      typeof onchainIssue.context?.revertSelector === 'string' ?
        onchainIssue.context.revertSelector
      : undefined
    return [
      'SWAP_ONCHAIN_FAILED',
      revertSelector === E2E_V3_TOO_LITTLE_RECEIVED_SELECTOR ? 'V3TooLittleReceived(slippage)' : undefined,
      revertSelector === E2E_PERMIT2_ALLOWANCE_EXPIRED_SELECTOR ? 'Permit2AllowanceExpired' : undefined,
      hash ? `tx=${hash}` : undefined,
      proxyRoute ? `rpc=${proxyRoute}` : undefined,
      onchainIssue.requestId ? `requestId=${onchainIssue.requestId}` : undefined,
    ]
      .filter(Boolean)
      .join(' ')
  }

  const revertedTxFailure = await readRevertedAnvilSwapTxFailure(walletRpcMonitor)
  if (revertedTxFailure) {
    return revertedTxFailure
  }

  const diagnostics = await readSwapE2eDiagnosticsFromPage(page)
  const onchainDiagnostic = diagnostics.find((entry) => entry.detail?.code === 'SWAP_ONCHAIN_FAILED')
  if (onchainDiagnostic) {
    return `swap diagnostics ${JSON.stringify(onchainDiagnostic.detail ?? {})}`
  }

  return null
}

async function readSwapPipelineFailure(
  page: Page,
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<string | null> {
  return readOnChainSwapFailureMessage(page, walletRpcMonitor)
}

type SwapPipelinePollResult = 'success' | 'continue' | 'pending'

function isSwapPipelineComplete(result: SwapPipelinePollResult): result is 'success' | 'continue' {
  return result === 'success' || result === 'continue'
}

function walletRpcMethodsSince(
  walletRpcMonitor: SwapWalletRpcMonitor,
  rpcCountBefore: number,
): SwapWalletRpcMethod[] {
  return walletRpcMonitor.methods.slice(rpcCountBefore)
}

function isPermitWalletRpcStep(methodsSinceClick: SwapWalletRpcMethod[]): boolean {
  return methodsSinceClick.some(
    (method) => method === 'eth_signTypedData_v4' || method === 'eth_signTypedData',
  )
}

async function pollSwapPipelineOnce(
  page: Page,
  anvil: ExtendedAnvilClient,
  submitLabel: RegExp,
  options?: {
    requireWalletRpcBeforeContinue?: boolean
    walletRpcCountBefore?: number
    walletRpcMonitor?: SwapWalletRpcMonitor
    mineMode?: AnvilSwapMineMode
  },
): Promise<SwapPipelinePollResult> {
  const mineMode = options?.mineMode ?? 'automine'
  const pipelineFailure = await readSwapPipelineFailure(page, options?.walletRpcMonitor)
  if (pipelineFailure) {
    throw new Error(`Swap pipeline failed before success UI: ${pipelineFailure}`)
  }

  if (await tryResolveSwapPipelineAfterOnChainSuccess(page, anvil, options?.walletRpcMonitor, mineMode)) {
    return 'success'
  }

  await acceptUpdatedQuoteOnReviewIfShown(page)

  if (await advancePermit2SwapProgress(page, anvil, options)) {
    return 'success'
  }
  await mineAnvilIfWalletHasPendingTxs(anvil, mineMode, options?.walletRpcMonitor)

  const revertedAfterMine = await readRevertedAnvilSwapTxFailure(options?.walletRpcMonitor)
  if (revertedAfterMine) {
    throw new Error(`Swap pipeline failed before success UI: ${revertedAfterMine}`)
  }

  if (await isProductionSwapSuccessState(page, options)) {
    return 'success'
  }

  const reviewShellOpen = await isSwapReviewModalShellOpen(page)
  if (reviewShellOpen && !(await isSwapReviewModalOpen(page))) {
    await mineAnvilIfWalletHasPendingTxs(anvil, mineMode, options?.walletRpcMonitor)
    return 'pending'
  }

  const actionableSubmit = await isActionableReviewSubmit(page, submitLabel)
  if (actionableSubmit.ready) {
    const methodsSinceClick =
      options?.walletRpcMonitor && options.walletRpcCountBefore !== undefined ?
        walletRpcMethodsSince(options.walletRpcMonitor, options.walletRpcCountBefore)
      : []
    const isNextSignOrSwapStep = /^(Sign and swap|Swap)$/i.test(actionableSubmit.text)
    if (isNextSignOrSwapStep) {
      if (isPermitWalletRpcStep(methodsSinceClick)) {
        await advancePermit2SwapProgress(page, anvil, options)
        await sealAnvilAfterWalletRpcStep(anvil, mineMode, {
          walletRpcMonitor: options?.walletRpcMonitor,
        })
        if (await isProductionSwapSuccessState(page, options)) {
          return 'success'
        }
        return 'pending'
      }
      return 'continue'
    }
    if (methodsSinceClick.includes('eth_sendTransaction') && !isPermitWalletRpcStep(methodsSinceClick)) {
      if (await isProductionSwapSuccessState(page, options)) {
        return 'success'
      }
      await advancePermit2SwapProgress(page, anvil, options)
      await sealAnvilAfterWalletRpcStep(anvil, mineMode, {
        walletRpcMonitor: options?.walletRpcMonitor,
      })
      await ensureReviewTradeQuoteReady(page)
      return 'pending'
    }
    if (isPermitWalletRpcStep(methodsSinceClick)) {
      await advancePermit2SwapProgress(page, anvil, options)
      await sealAnvilAfterWalletRpcStep(anvil, mineMode, {
        walletRpcMonitor: options?.walletRpcMonitor,
      })
      if (await isProductionSwapSuccessState(page, options)) {
        return 'success'
      }
      return 'pending'
    }
    if (options?.requireWalletRpcBeforeContinue) {
      const rpcBefore = options.walletRpcCountBefore ?? 0
      const rpcCount = options.walletRpcMonitor?.methods.length ?? 0
      if (rpcCount <= rpcBefore) {
        return 'pending'
      }
    }
    return 'continue'
  }

  if (await isProductionSwapSuccessState(page, options)) {
    return 'success'
  }

  const methodsSinceClick =
    options?.walletRpcMonitor && options.walletRpcCountBefore !== undefined ?
      walletRpcMethodsSince(options.walletRpcMonitor, options.walletRpcCountBefore)
    : []
  if (methodsSinceClick.includes('eth_sendTransaction') && !isPermitWalletRpcStep(methodsSinceClick)) {
    await advancePermit2SwapProgress(page, anvil, options)
    await mineAnvilIfWalletHasPendingTxs(anvil, mineMode, options?.walletRpcMonitor)
  }

  return 'pending'
}

async function describeSwapPipelinePollState(
  page: Page,
  submitLabel: RegExp,
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<string> {
  const actionableSubmit = await isActionableReviewSubmit(page, submitLabel)
  const confirmVisible = await isSwapReviewModalOpen(page)
  const reviewShellOpen = await isSwapReviewModalShellOpen(page)
  const reviewVisible = await swapReviewButton(page).first().isVisible().catch(() => false)
  const inputValue = await page.getByTestId(TestID.AmountInputIn).inputValue().catch(() => null)
  const pendingPatterns = [
    /Approval pending/i,
    /Swap pending/i,
    /Swap submitted/i,
    /Confirm in wallet/i,
    /Submitting swap/i,
    /Finalizing quote/i,
  ]
  const visiblePending: string[] = []
  for (const pattern of pendingPatterns) {
    if (await page.getByText(pattern).isVisible().catch(() => false)) {
      visiblePending.push(pattern.source)
    }
  }
  const txInspections =
    walletRpcMonitor?.sentTransactionHashes.length ?
      await inspectLatestAnvilSwapTxReceipts(
        resolveAnvilMainnetRpcHttpUrl(),
        walletRpcMonitor.sentTransactionHashes,
      )
    : []
  const revertedTxSummary = txInspections
    .filter((entry) => entry.status === 'reverted')
    .map((entry) => formatAnvilSwapTxInspection(entry))
    .join(' | ')
  return [
    `confirmVisible=${confirmVisible} shellOpen=${reviewShellOpen} enabled=${actionableSubmit.enabled} text=${JSON.stringify(actionableSubmit.text)} label=${submitLabel}`,
    `reviewVisible=${reviewVisible} input=${JSON.stringify(inputValue)}`,
    `walletRpc=${walletRpcMonitor?.methods.join(',') ?? '(none)'}`,
    `txHashes=${walletRpcMonitor?.sentTransactionHashes.join(',') ?? '(none)'}`,
    revertedTxSummary ? `revertedTx=${revertedTxSummary}` : undefined,
    `pendingUi=${visiblePending.length ? visiblePending.join('|') : '(none)'}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Wait for Permit2 / swap pipeline after a review confirm click.
 * Returns `continue` when wallet RPC finished a step but review submit is ready again (Permit2 sign → Swap).
 */
async function waitForSwapPipelineAfterConfirm(
  page: Page,
  anvil: ExtendedAnvilClient,
  submitLabel: RegExp,
  options?: {
    requireWalletRpcBeforeContinue?: boolean
    walletRpcCountBefore?: number
    walletRpcMonitor?: SwapWalletRpcMonitor
    mineMode?: AnvilSwapMineMode
  },
): Promise<'success' | 'continue'> {
  let lastResult: SwapPipelinePollResult = 'pending'
  const mineMode = options?.mineMode ?? 'automine'
  try {
    await expect
      .poll(
        async () => {
          lastResult = await pollSwapPipelineOnce(page, anvil, submitLabel, options)
          return isSwapPipelineComplete(lastResult)
        },
        // Wallet RPC already finished before this wait — only UI finalize / form reset remain.
        // Do not reuse the 2m Review-CTA quote budget (burns soft test timeout on double-swap specs).
        { timeout: SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS },
      )
      .toBe(true)
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Swap pipeline failed')) {
      throw error
    }
    if (error instanceof Error && error.message.startsWith('Swap did not succeed')) {
      throw error
    }
    if (await tryResolveSwapPipelineAfterOnChainSuccess(page, anvil, options?.walletRpcMonitor, mineMode)) {
      return 'success'
    }
    throw new Error(
      [
        `Swap pipeline did not reach success or actionable review submit within ${SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS}ms.`,
        await describeSwapPipelinePollState(page, submitLabel, options?.walletRpcMonitor),
        formatSwapFormForensicsForError(
          await readSwapFormForensicsFromPage(page).catch(() => {
            const swapFormForensics = {
            capturedAt: Date.now(),
            path: '(page closed)',
            href: '(page closed)',
            reviewButtonText: null,
            actionableReviewButtonText: null,
            reviewSwapTestIdVisible: false,
            reviewRoleMatchVisible: false,
            reviewButtonEnabled: null,
            swapReviewModalShellOpen: false,
            visibleWarningModalButtons: [],
            amountInputIn: null,
            amountInputOut: null,
            walletConnectedVisible: false,
            reviewSubmitButtonText: null,
            reviewSubmitButtonEnabled: null,
            swapApprovalDiagnostic: null,
            visiblePendingLabels: [],
            swapDiagnosticsCount: 0,
            traceIssueCount: 0,
            recentTraceIssues: [],
            traceSpanCount: 0,
            recentTraceSpans: [],
            walletCapabilitiesDiagnostic: null,
            amountInputInActionability: null,
            recentSwapDiagnostics: [],
          }
          return swapFormForensics
        }),
        ),
      ].join('\n'),
    )
  }

  if (!isSwapPipelineComplete(lastResult)) {
    throw new Error('Swap pipeline poll ended without success or actionable review submit')
  }
  return lastResult
}

const SWAP_WALLET_RPC_WAIT_MS = 45_000

/**
 * Confirmed ActivityPopup lifetime is production {@link DEFAULT_TXN_DISMISS_MS} (10s).
 * Watch only that window after seal — do not pad with wallet-RPC budgets.
 */
const CONFIRMED_ACTIVITY_TOAST_WATCH_MS = DEFAULT_TXN_DISMISS_MS

function startConfirmedActivityToastWatch(page: Page): Promise<void> {
  return expect
    .poll(async () => noteSwapSuccessUi(page), {
      timeout: CONFIRMED_ACTIVITY_TOAST_WATCH_MS,
    })
    .toBe(true)
    .catch(() => undefined)
}

async function readLiquidityE2eDiagnosticsFromPage(
  page: Page,
): Promise<Array<{ source: string; detail?: Record<string, unknown> }>> {
  return page.evaluate(() => window.__liquidityE2eDiagnostics ?? [])
}

const SWAP_OR_WRAP_FINALIZE_STEP_TYPES = new Set([
  'SwapTransaction',
  'SwapTransactionAsync',
  'SwapTransactionBatched',
  'WrapTransaction',
])

function isSwapOrWrapFinalizeDiagnostic(event: {
  source: string
  detail?: Record<string, unknown>
}): boolean {
  if (
    event.source !== 'wait.receipt.finalize_dispatched' &&
    event.source !== 'wait.receipt.completed'
  ) {
    return false
  }
  const stepType = event.detail?.stepType
  return typeof stepType === 'string' && SWAP_OR_WRAP_FINALIZE_STEP_TYPES.has(stepType)
}

/** Latch success when saga finalized on-chain even if the toast already auto-dismissed. */
async function latchConfirmedToastFromPipelineDiagnostics(page: Page): Promise<boolean> {
  if (swapConfirmedActivityToastSeen) {
    return true
  }
  const liquidity = await readLiquidityE2eDiagnosticsFromPage(page)
  if (liquidity.some(isSwapOrWrapFinalizeDiagnostic)) {
    swapConfirmedActivityToastSeen = true
    return true
  }
  const swapDiagnostics = await readSwapE2eDiagnosticsFromPage(page)
  if (swapDiagnostics.some((event) => event.source === 'swapFlowLoggers.logSwapFinalized')) {
    swapConfirmedActivityToastSeen = true
    return true
  }
  // Trace issues survive GraphQL ring-buffer rotation of __liquidityE2eDiagnostics.
  const traceSnapshot = await readE2eTraceSnapshotFromPage(page)
  const hasConfirmedPipelineIssue = [...(traceSnapshot?.issues ?? [])].some(
    (issue) =>
      issue.code === SWAP_E2E_PIPELINE_ISSUE_CODES.TTS_AMPLITUDE_EMITTED ||
      (issue.code === LiquidityE2eIssueCode.WaitReceiptFinalizeDispatched &&
        typeof issue.context?.stepType === 'string' &&
        SWAP_OR_WRAP_FINALIZE_STEP_TYPES.has(issue.context.stepType)) ||
      (issue.code === LiquidityE2eIssueCode.WaitReceiptCompleted &&
        typeof issue.context?.stepType === 'string' &&
        SWAP_OR_WRAP_FINALIZE_STEP_TYPES.has(issue.context.stepType)),
  )
  if (hasConfirmedPipelineIssue) {
    swapConfirmedActivityToastSeen = true
    return true
  }
  return false
}

/**
 * If TokenApproval already initiated and still no wallet RPC after a short grace, fail closed —
 * waiting the full {@link SWAP_WALLET_RPC_WAIT_MS} only burns wall clock on a dead provider path.
 */
const TOKEN_APPROVAL_WITHOUT_WALLET_RPC_GRACE_MS = 5_000

async function raceWalletActivityOrTokenApprovalDeadEnd(
  page: Page,
  anvil: ExtendedAnvilClient,
  walletRpcMonitor: SwapWalletRpcMonitor,
  rpcCountBefore: number,
  timeoutMs: number,
): Promise<void> {
  let settled = false
  const activity = walletRpcMonitor
    .waitForWalletActivity(anvil, TEST_WALLET_ADDRESS, timeoutMs)
    .finally(() => {
      settled = true
    })

  const deadEnd = (async () => {
    let initiatedAt: number | undefined
    const deadline = Date.now() + timeoutMs
    while (!settled && Date.now() < deadline) {
      await walletRpcMonitor.refreshFromPage()
      if (walletRpcMonitor.methods.length > rpcCountBefore) {
        return
      }
      const diagnostics = await readSwapE2eDiagnosticsFromPage(page)
      const initiated = diagnostics.some((event) => {
        if (/TokenApproval\.initiated|tx\.step\.TokenApproval\.initiated/i.test(event.source)) {
          return true
        }
        const detail = event.detail
        if (!detail || typeof detail !== 'object') {
          return false
        }
        const name = (detail as { name?: unknown }).name
        const stepType = (detail as { stepType?: unknown }).stepType
        return (
          (typeof name === 'string' && /TokenApproval initiated/i.test(name)) ||
          (typeof stepType === 'string' && stepType === 'TokenApproval' && typeof name === 'string' && /initiated/i.test(name))
        )
      })
      if (initiated) {
        initiatedAt ??= Date.now()
        if (Date.now() - initiatedAt >= TOKEN_APPROVAL_WITHOUT_WALLET_RPC_GRACE_MS) {
          const rpcMethods = walletRpcMonitor.methods.slice(rpcCountBefore)
          throw new Error(
            [
              `TokenApproval initiated but no wallet RPC within ${TOKEN_APPROVAL_WITHOUT_WALLET_RPC_GRACE_MS}ms — failing closed (not waiting full ${timeoutMs}ms).`,
              formatSwapPipelineDebug(rpcMethods, diagnostics),
            ].join('\n'),
          )
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  })()

  await Promise.race([activity, deadEnd])
}

function formatSwapPipelineDebug(rpcMethods: string[], diagnostics: SwapE2eDiagnosticEvent[]): string {
  return [
    `wallet RPC methods seen: ${rpcMethods.length ? rpcMethods.join(', ') : '(none)'}`,
    `swap diagnostics: ${
      diagnostics.length ?
        diagnostics.map((e) => `${e.source} ${JSON.stringify(e.detail ?? {})}`).join(' | ')
      : '(none)'
    }`,
  ].join('\n')
}

/** Review step: confirm (Swap / Permit2). Default `mineMode: 'automine'` = production sealing. */
export async function confirmSwapReview(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: {
    submitLabel?: RegExp
    walletRpcMonitor?: SwapWalletRpcMonitor
    /** Default `automine` (production). Use `manual` only for Cypress intermediate-screens asserts. */
    mineMode?: AnvilSwapMineMode
  },
): Promise<void> {
  const mineMode = options?.mineMode ?? 'automine'
  // Production: ReadyTransactionMiner seals; never race with manual `evm_mine`.
  // Intermediate screens: automine off so pending copy stays visible until explicit mine.
  await setAnvilAutomine(mineMode === 'automine')

  const label = options?.submitLabel ?? REVIEW_SUBMIT_LABEL
  const maxSteps = 4
  const walletRpcMonitor = options?.walletRpcMonitor ?? await installSwapWalletRpcMonitor(page)
  const rpcMethodsBeforeFirstClick = walletRpcMonitor.methods.length
  let needsNewClick = true
  swapConfirmedActivityToastSeen = false

  for (let step = 0; step < maxSteps; step++) {
    if (needsNewClick) {
      const submit = visibleSwapConfirmButton(page)
      await waitForReviewSubmitReady(page, label)
      await ensureSwapWalletProviderPatched(page)
      const rpcCountBeforeClick = walletRpcMonitor.methods.length

      const submitTextBeforeClick = ((await submit.textContent().catch(() => null)) ?? '').trim()
      // Anvil fork only: tip can lag wall clock; Permit2 allowance expiration is checked vs block.timestamp.
      // Align before Sign (not Approve) — production signs the latest accepted quote's permitData.
      const shouldSyncTimestampBeforeSign = /^Sign and swap$/i.test(submitTextBeforeClick)
      if (shouldSyncTimestampBeforeSign) {
        await advanceAnvilBlockTimestamp()
        // Time sync may mine an empty block before wallet send — OK (no pending wallet hash yet).
        await mineAnvilResilient(anvil)
        // Production: AcceptNewQuoteRow if polling refreshed. Do not re-enter the 2m Review CTA poll —
        // CTA was already Sign-ready at loop entry; a second waitForReviewSubmitReady burns wall clock.
        await ensureReviewTradeQuoteReady(page)
      }
      // Do not abort `/v1/quote` around Swap click (same as submitOpenSwapReviewLeavePending):
      // freeze-before/during-click races with review validity (`newTradeRequiresAcceptance` /
      // missing txRequests) and force-clicks a Tamagui-disabled CTA with no onPress. Production
      // WEB-3854 sets `isSubmitting` via flushSync before quote refresh can interrupt the saga.
      await domClick(submit)
      await acknowledgeSwapReviewWarningIfOpen(page)

      const perAttemptMs = Math.ceil(SWAP_WALLET_RPC_WAIT_MS / maxSteps)
      try {
        await raceWalletActivityOrTokenApprovalDeadEnd(
          page,
          anvil,
          walletRpcMonitor,
          rpcCountBeforeClick,
          perAttemptMs,
        )
      } catch (error) {
        if (error instanceof Error && error.message.includes('TokenApproval initiated but no wallet RPC')) {
          throw error
        }
        const confirmInWallet = await page.getByText(/Confirm in wallet/i).isVisible().catch(() => false)
        const submitting = await page.getByText(/Submitting swap/i).isVisible().catch(() => false)
        if (confirmInWallet || submitting) {
          // Click landed; keep waiting for wallet RPC for the remaining budget.
          const remainingMs = Math.max(perAttemptMs, SWAP_WALLET_RPC_WAIT_MS - perAttemptMs * (step + 1))
          await raceWalletActivityOrTokenApprovalDeadEnd(
            page,
            anvil,
            walletRpcMonitor,
            rpcCountBeforeClick,
            remainingMs,
          ).catch(() => undefined)
        } else if (step + 1 >= maxSteps) {
          const diagnostics = await readSwapE2eDiagnosticsFromPage(page)
          const rpcMethods = walletRpcMonitor.methods.slice(rpcMethodsBeforeFirstClick)
          const submitText = (await submit.textContent().catch(() => null)) ?? ''
          throw new Error(
            [
              `Review Swap did not reach wallet RPC within ${SWAP_WALLET_RPC_WAIT_MS}ms.`,
              formatSwapPipelineDebug(rpcMethods, diagnostics),
              `submitTextBeforeClick=${JSON.stringify(submitTextBeforeClick)} submitTextAfter=${JSON.stringify(submitText)} confirmInWallet=${confirmInWallet} submitting=${submitting}`,
            ].join('\n'),
          )
        } else {
          // CTA still idle (quote refresh flipped validity mid-click) — retry like leavePending.
          needsNewClick = true
          continue
        }
      }

      await sealAnvilAfterWalletRpcStep(anvil, mineMode, { walletRpcMonitor })
      // Production Confirmed toast appears after receipt finalize — watch only DEFAULT_TXN_DISMISS_MS.
      await startConfirmedActivityToastWatch(page)
      if (/^Approve and swap$/i.test(submitTextBeforeClick)) {
        // Production: after ERC-20 approve, check_approval returns approval:null; Accept if quote refreshed.
        // Cap wait — do not burn the full 2m form-ready budget between Approve and Sign.
        await waitForPermit2PreApprovedFormReady(page, SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS).catch(() => undefined)
        await ensureReviewTradeQuoteReady(page)
      }
      await advancePermit2SwapProgress(page, anvil, { walletRpcMonitor, mineMode })
      needsNewClick = false

      const pipelineOutcome = await waitForSwapPipelineAfterConfirm(page, anvil, label, {
        requireWalletRpcBeforeContinue: true,
        walletRpcCountBefore: rpcCountBeforeClick,
        walletRpcMonitor,
        mineMode,
      }).catch(async (error) => {
        if (!swapConfirmedActivityToastSeen) {
          await recordConfirmedToastMissingIssue(page, walletRpcMonitor)
        }
        throw error
      })
      if (pipelineOutcome === 'success') {
        return
      }

      const pipelineFailure = await readSwapPipelineFailure(page, walletRpcMonitor)
      if (pipelineFailure) {
        throw new Error(`Swap pipeline failed after confirm: ${pipelineFailure}`)
      }

      if (pipelineOutcome === 'continue') {
        if (await isSwapSagaInFlight(page)) {
          step -= 1
          needsNewClick = false
          continue
        }
        needsNewClick = true
        continue
      }

      if (await isProductionSwapSuccessState(page, { walletRpcMonitor })) {
        return
      }

      // Review may close while receipt finalize / activity toast is still in flight — keep polling
      // until production success or failure (do not treat "modal gone" as success by itself).
      const reviewClosed = !(await visibleSwapConfirmButton(page).isVisible().catch(() => false))
      if (reviewClosed) {
        needsNewClick = false
        continue
      }

      const text = (await visibleSwapConfirmButton(page).textContent().catch(() => null)) ?? ''
      const stillActionable =
        (await visibleSwapConfirmButton(page).isEnabled().catch(() => false)) &&
        label.test(text) &&
        !/pending/i.test(text)
      if (!stillActionable) {
        needsNewClick = false
        continue
      }
      needsNewClick = true
      continue
    }

    // Saga still running after first click — keep sealing/polling without re-clicking (Cypress parity).
    await advancePermit2SwapProgress(page, anvil, { walletRpcMonitor, mineMode })
    await sealAnvilAfterWalletRpcStep(anvil, mineMode, { walletRpcMonitor })
    const pipelineOutcome = await waitForSwapPipelineAfterConfirm(page, anvil, label, {
      walletRpcMonitor,
      mineMode,
    }).catch(async (error) => {
      if (!swapConfirmedActivityToastSeen) {
        await recordConfirmedToastMissingIssue(page, walletRpcMonitor)
      }
      throw error
    })
    if (pipelineOutcome === 'success') {
      return
    }
    const pipelineFailure = await readSwapPipelineFailure(page, walletRpcMonitor)
    if (pipelineFailure) {
      throw new Error(`Swap pipeline failed after confirm: ${pipelineFailure}`)
    }
    if (await isProductionSwapSuccessState(page, { walletRpcMonitor })) {
      return
    }
    if (!(await isSwapSagaInFlight(page))) {
      needsNewClick = true
    }
  }

  if (!swapConfirmedActivityToastSeen) {
    await recordConfirmedToastMissingIssue(page, walletRpcMonitor)
    throw new Error(
      `Production Confirmed ActivityPopup (Swapped/Wrapped/Unwrapped) was never observed within ${DEFAULT_TXN_DISMISS_MS}ms dismiss window.`,
    )
  }
  throw new Error(
    `confirmSwapReview exhausted ${maxSteps} steps without production success (toastSeen=${swapConfirmedActivityToastSeen}).`,
  )
}

/** Record dedicated diary issue when Confirmed ActivityPopup was never latched. */
async function recordConfirmedToastMissingIssue(
  page: Page,
  walletRpcMonitor?: SwapWalletRpcMonitor,
): Promise<void> {
  const formReady = await isSwapFormReadyAfterSuccess(page).catch(() => false)
  await recordE2eIssueViaPlaywright(page, {
    severity: 'error',
    code: SWAP_E2E_PIPELINE_ISSUE_CODES.CONFIRMED_TOAST_MISSING,
    message: `Production Confirmed ActivityPopup (Swapped/Wrapped/Unwrapped) missing within ${DEFAULT_TXN_DISMISS_MS}ms`,
    context: buildSwapConfirmedToastMissingE2eContext({
      hash: walletRpcMonitor?.sentTransactionHashes.at(-1),
      walletRpcMethods: walletRpcMonitor?.methods,
      formReady,
      dismissMs: DEFAULT_TXN_DISMISS_MS,
    }),
  })
}

/** After success, production closes review (`setScreen(Form)`) and resets the form. */
export async function expectSwapFormReadyAfterSuccess(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: { walletRpcMonitor?: SwapWalletRpcMonitor },
): Promise<void> {
  await setAnvilAutomine(true)
  // Inclusion already sealed in confirmSwapReview — do not re-block 5s on every poll (burns
  // double-swap soft budgets). One best-effort check, then poll form reset only.
  await awaitAnvilWalletTxInclusion(anvil, options?.walletRpcMonitor, 2_000).catch(() => undefined)
  await expect
    .poll(
      async () => {
        const failure = await readOnChainSwapFailureMessage(page, options?.walletRpcMonitor)
        if (failure) {
          throw new Error(`Swap did not succeed: ${failure}`)
        }
        return isSwapFormReadyAfterSuccess(page)
      },
      { timeout: SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS },
    )
    .toBe(true)

  await expect(page.getByTestId(TestID.AmountInputIn)).toHaveValue('', {
    timeout: SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS,
  })
  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({
    timeout: SWAP_E2E_SUCCESS_FORM_TIMEOUT_MS,
  })

  // Hard production gate: Confirmed ActivityPopup (Swapped/Wrapped/Unwrapped) must have been
  // observed within DEFAULT_TXN_DISMISS_MS (ephemeral). Do not accept form-reset alone as success.
  if (!swapConfirmedActivityToastSeen) {
    await recordConfirmedToastMissingIssue(page, options?.walletRpcMonitor)
    throw new Error(
      `Production Confirmed ActivityPopup (Swapped/Wrapped/Unwrapped) was never observed within ${DEFAULT_TXN_DISMISS_MS}ms dismiss window.`,
    )
  }
}
