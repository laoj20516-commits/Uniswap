import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { DEFAULT_TXN_DISMISS_MS } from 'constants/misc'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { E2E_UI_MICRO_INTERACTION_TIMEOUT_MS, SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { resolveE2eBackendOrigin } from 'playwright/utils/backendParitySmoke'
import { domClick } from 'playwright/utils/domClick'
import { E2E_ANVIL_FORK_SWAP_SLIPPAGE_TOLERANCE_PERCENT } from 'utilities/src/e2e/swapForkSlippage'
import type { ApprovalRequest } from 'uniswap/src/data/tradingApi/__generated__'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { initialTransactionSettingsState } from 'uniswap/src/features/transactions/components/settings/slice'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Production redux-persist + localforage LOCALSTORAGE key.
 * Must match Cypress `cypress/utils/user-state.ts` and
 * `localforage` prefix `redux/` + `persist:interface` (storeFactory key).
 */
const REDUX_PERSIST_STORAGE_KEY = 'redux/persist:interface'
/** Keep in sync with `state/migrations` PERSIST_VERSION. */
const REDUX_PERSIST_VERSION = 29
const TRANSACTION_SETTINGS_SWAP_KEY = 'swap'

/**
 * Quote-only warm address (parity with packages/uniswap useTrade UNCONNECTED_ADDRESS).
 * Warm must not pass a real wallet: CLASSIC permitData waits on Permit2 nonce eth_call
 * and competed with the Anvil RPC gate / wallet prep during beforeAll.
 */
const WARM_QUOTE_UNCONNECTED_SWAPPER = '0xAAAA44272dc658575Ba38f43C438447dDED45358'

type PersistedTransactionSettingsSlice = {
  customSlippageTolerance?: number
  customDeadline?: number
  selectedProtocols?: string[]
  isV4HookPoolsEnabled?: boolean
  slippageWarningModalSeen?: boolean
  oneClickSwapEnabled?: boolean
  oneClickSwapOverrideDisabled?: boolean
}

type PersistedInterfaceState = {
  transactionSettings?: Record<string, PersistedTransactionSettingsSlice>
  _persist?: { version?: number; rehydrated?: boolean }
}

/**
 * Browser init script body (serialized by Playwright). Seeds production TransactionSettings
 * into the same localStorage key the app rehydrates.
 * Always merges `defaults` first so partial patches cannot omit required fields
 * (e.g. `selectedProtocols`) and crash Trade Routing Preference on settings open.
 */
function seedTransactionSettingsInBrowser(args: {
  storageKey: string
  settingsKey: string
  persistVersion: number
  defaults: PersistedTransactionSettingsSlice
  patch: { customSlippageTolerance?: number; customDeadline?: number }
}): void {
  try {
    const raw = localStorage.getItem(args.storageKey)
    const persisted: PersistedInterfaceState = raw
      ? (JSON.parse(raw) as PersistedInterfaceState)
      : { _persist: { version: args.persistVersion, rehydrated: true } }
    persisted._persist = {
      version: args.persistVersion,
      rehydrated: true,
      ...(persisted._persist ?? {}),
    }
    persisted.transactionSettings = persisted.transactionSettings ?? {}
    persisted.transactionSettings[args.settingsKey] = {
      ...args.defaults,
      ...(persisted.transactionSettings[args.settingsKey] ?? {}),
      ...args.patch,
    }
    localStorage.setItem(args.storageKey, JSON.stringify(persisted))
  } catch {
    // Best-effort; settings may remain defaults until UI sets them.
  }
}

const E2E_TRANSACTION_SETTINGS_DEFAULTS: PersistedTransactionSettingsSlice = {
  selectedProtocols: [...initialTransactionSettingsState.selectedProtocols],
  isV4HookPoolsEnabled: initialTransactionSettingsState.isV4HookPoolsEnabled,
  // Fork seed uses 20% custom slippage — mark warning seen so open/close settings cannot
  // race SlippageWarningModal over the Max slippage control during E2E.
  slippageWarningModalSeen: true,
  oneClickSwapEnabled: initialTransactionSettingsState.oneClickSwapEnabled,
  oneClickSwapOverrideDisabled: initialTransactionSettingsState.oneClickSwapOverrideDisabled,
}

/**
 * Seed swap slippage before navigation (production `TransactionSettingsContext` / quote API path).
 * Must run before the first `page.goto` for the test page.
 */
export async function seedE2eSwapSlippageTolerance(
  page: Page,
  slippageTolerancePercent: number = E2E_ANVIL_FORK_SWAP_SLIPPAGE_TOLERANCE_PERCENT,
): Promise<void> {
  await page.addInitScript(seedTransactionSettingsInBrowser, {
    storageKey: REDUX_PERSIST_STORAGE_KEY,
    settingsKey: TRANSACTION_SETTINGS_SWAP_KEY,
    persistVersion: REDUX_PERSIST_VERSION,
    defaults: E2E_TRANSACTION_SETTINGS_DEFAULTS,
    patch: { customSlippageTolerance: slippageTolerancePercent },
  })
}

/**
 * Production UI path: SwapFormSettings → Max slippage → SlippageControl input.
 * Prefer this over brittle hasText locators (seeded fork slippage is often an integer like `20`, not `5.50`).
 */
export async function setCustomSlippageViaSwapSettings(
  page: Page,
  slippagePercent: string,
): Promise<void> {
  await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({
    timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
  })
  // Production: user can dismiss Confirmed toast (X) — do not burn full DEFAULT_TXN_DISMISS_MS
  // when the close control is already hittable.
  const activityPopup = page.getByTestId(TestID.ActivityPopup)
  if (await activityPopup.isVisible({ timeout: 1_000 }).catch(() => false)) {
    const closeIcon = page.getByTestId(TestID.ActivityPopupCloseIcon)
    if (await closeIcon.isVisible({ timeout: 500 }).catch(() => false)) {
      await domClick(closeIcon)
    }
    await expect(activityPopup).not.toBeVisible({ timeout: DEFAULT_TXN_DISMISS_MS })
  }
  const expectedAfterBlur = Number.parseFloat(slippagePercent).toFixed(2)
  // Single closed loop: open settings → set value via DOM input/change (ui Input bridge) →
  // assert formatted value. Avoid locator.blur (detach hang) and split toPass races (panel close).
  await expect(async () => {
    const input = page.getByTestId(TestID.SlippageInput)
    if (!(await input.isVisible().catch(() => false))) {
      await domClick(page.getByTestId(TestID.SwapSettings))
    }
    await expect(page.getByText('Max slippage')).toBeVisible({
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })
    await expect(input).toBeVisible({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })
    await expect(input).toBeEditable({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })
    // Do not click — popover remount leaves force-click waiting forever (trace: click before, no after).
    await input.evaluate((el, nextValue) => {
      const inputEl = el instanceof HTMLInputElement ? el : el.querySelector('input')
      if (!(inputEl instanceof HTMLInputElement)) {
        throw new Error('swap-slippage-input is not an HTMLInputElement')
      }
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      valueSetter?.call(inputEl, nextValue)
      inputEl.dispatchEvent(new Event('input', { bubbles: true }))
      inputEl.dispatchEvent(new Event('change', { bubbles: true }))
      inputEl.blur()
    }, slippagePercent)
    await expect(input).toHaveValue(expectedAfterBlur, {
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })
  }).toPass({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
  await domClick(page.getByTestId(TestID.SwapSettings))
  // Closing while custom ≥20% can open SlippageWarningModal (production); dismiss if present.
  const slippageWarningClose = page.getByRole('button', { name: /^Close$/i })
  if (await slippageWarningClose.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await domClick(slippageWarningClose)
  }
  await expect(page.getByTestId(TestID.SlippageInput)).not.toBeVisible({
    timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
  })
}

/**
 * Seed swap transaction deadline (minutes) before navigation — production
 * `TransactionSettingsContext` → `getTradeSettingsDeadline` → CreateSwapRequest.deadline.
 */
export async function seedE2eSwapCustomDeadline(
  page: Page,
  customDeadlineMinutes: number = 1,
): Promise<void> {
  await page.addInitScript(seedTransactionSettingsInBrowser, {
    storageKey: REDUX_PERSIST_STORAGE_KEY,
    settingsKey: TRANSACTION_SETTINGS_SWAP_KEY,
    persistVersion: REDUX_PERSIST_VERSION,
    defaults: E2E_TRANSACTION_SETTINGS_DEFAULTS,
    patch: { customDeadline: customDeadlineMinutes },
  })
}

/** Real quote/swap/check_approval against backend; body.simulateTransaction left to the client (Anvil eth_call). */
export async function prepareAnvilForkSwapTradingApi(page: Page): Promise<void> {
  // Pin CLASSIC and strip UniswapX protocols so warm-stack DUTCH_V2 local filler cannot win
  // on Permit2 / classic Anvil suites (even if a feature-flag leak leaves UX in the client body).
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.quote, (data) => {
    const protocols = Array.isArray(data?.protocols)
      ? data.protocols.filter(
          (protocol: unknown) =>
            protocol !== 'UNISWAPX_V2' &&
            protocol !== 'UNISWAPX_V3' &&
            protocol !== 'PRIORITY',
        )
      : data?.protocols
    return {
      ...data,
      routingPreference: 'CLASSIC',
      ...(protocols !== undefined ? { protocols } : {}),
    }
  })
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap7702)
  // Same closed-loop proxy path as the form's Permit2 gate (POST /v1/check_approval).
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.approval)
}

/** Definitive warm-quote failures — retrying only burns another full SOR/Anvil budget. */
function isNonRetryableWarmQuoteFailure(status: number, body: string): boolean {
  if (status >= 400 && status < 500) {
    return true
  }
  if (status === 504 || status === 503) {
    return true
  }
  return /RequestDurationLimitReached|deadline exceeded|QUOTE_ERROR/i.test(body)
}

/**
 * Prime AlphaRouter / pool cache before the browser's first POST /v1/quote (cold fork quotes can exceed 60s).
 * Best-effort when `failClosed` is false; closed-loop suites must set `failClosed: true` and fail immediately.
 */
export async function warmClassicTradingQuoteOnBackend(params: {
  tokenIn: string
  tokenOut: string
  amount: string
  /**
   * @deprecated Warm quotes always use the unconnected swapper so Permit2 nonce is skipped.
   * Passing a wallet address hung warm quotes under Anvil load (gate + permit eth_call).
   */
  walletAddress?: string
  slippageTolerance?: number
  /** Default 90s — one production-length warm pass (no stacked retry budgets). */
  timeoutMs?: number
  /**
   * Extra attempts only for transient transport failures (network abort).
   * HTTP 4xx/503/504 / deadline responses never retry — fail immediately.
   * Default: 1 when `failClosed`, else 2.
   */
  maxAttempts?: number
  /** When true, throw on first non-retryable failure or exhausted attempts (Permit2 / UniswapX). */
  failClosed?: boolean
}): Promise<void> {
  const { waitForAnvilRpcReady } = await import('test-fixtures/anvil/testWallet')
  const { resolveAnvilMainnetRpcHttpUrl } = await import('test-fixtures/anvil/anvilRpcUrl')
  const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
  const timeoutMs = params.timeoutMs ?? 90_000
  const failClosed = params.failClosed === true
  const maxAttempts = Math.max(1, params.maxAttempts ?? (failClosed ? 1 : 2))
  let lastError: string | undefined

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 15_000 })
      const origin = resolveE2eBackendOrigin()
      const res = await fetch(`${origin}/api/trading/v1/quote`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tokenIn: params.tokenIn,
          tokenOut: params.tokenOut,
          tokenInChainId: 1,
          tokenOutChainId: 1,
          amount: params.amount,
          type: 'EXACT_INPUT',
          // Always unconnected: warm only primes pool/SOR cache — live UI quote supplies Permit2.
          swapper: WARM_QUOTE_UNCONNECTED_SWAPPER,
          slippageTolerance: params.slippageTolerance ?? E2E_ANVIL_FORK_SWAP_SLIPPAGE_TOLERANCE_PERCENT,
          routingPreference: 'CLASSIC',
          // Warm uses UNCONNECTED_ADDRESS — backend skips eth_call for that sender anyway.
          simulateTransaction: true,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok) {
        const body = await res.text().catch(() => '')
        lastError = `${res.status}: ${body.slice(0, 200)}`
        // eslint-disable-next-line no-console -- E2E diagnostics
        console.warn(
          `[warmClassicTradingQuoteOnBackend] attempt ${attempt}/${maxAttempts} failed (${lastError})`,
        )
        if (failClosed || isNonRetryableWarmQuoteFailure(res.status, body)) {
          throw new Error(`[warmClassicTradingQuoteOnBackend] ${lastError}`)
        }
        if (attempt < maxAttempts) {
          continue
        }
        break
      }
      await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 15_000 })
      return
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
      if (lastError.startsWith('[warmClassicTradingQuoteOnBackend]')) {
        throw error
      }
      // eslint-disable-next-line no-console -- E2E diagnostics
      console.warn(
        `[warmClassicTradingQuoteOnBackend] attempt ${attempt}/${maxAttempts} error: ${lastError}`,
      )
      if (failClosed && attempt >= maxAttempts) {
        throw new Error(`[warmClassicTradingQuoteOnBackend] ${lastError}`)
      }
      if (attempt >= maxAttempts) {
        break
      }
      // Transport-only retry (no sleep) — next attempt starts immediately.
    }
  }

  if (failClosed) {
    throw new Error(`[warmClassicTradingQuoteOnBackend] failed after ${maxAttempts} attempts: ${lastError}`)
  }
  // eslint-disable-next-line no-console -- E2E diagnostics
  console.warn(`[warmClassicTradingQuoteOnBackend] skip warm quote: ${lastError}`)
}

/**
 * Prime POST /v1/check_approval (ERC-20 + Permit2 allowance reads + optional gas) before the browser
 * form gate. Backend startup only warms raw eth_calls; the full handler (deadline, gas, calldata)
 * still cold-starts on the first UI request and can hit 504 under Anvil load.
 *
 * Call after on-chain allowance setup/clear so the warm response matches the wallet state the UI will see.
 */
export async function warmCheckApprovalOnBackend(params: {
  walletAddress: string
  token: string
  amount: string
  chainId?: number
  /** When set, assert approval calldata presence/absence matches on-chain expectation. */
  expectApprovalTx?: boolean
  /** Default 15s — must finish under frontend axios / service deadline budgets. */
  timeoutMs?: number
  /**
   * When true (Permit2 closed-loop), throw on non-200 / mismatch so the suite does not burn
   * SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS waiting on a cold or failed check_approval.
   */
  failClosed?: boolean
}): Promise<void> {
  const { waitForAnvilRpcReady } = await import('test-fixtures/anvil/testWallet')
  const { resolveAnvilMainnetRpcHttpUrl } = await import('test-fixtures/anvil/anvilRpcUrl')
  const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
  const timeoutMs = params.timeoutMs ?? 15_000
  const failClosed = params.failClosed ?? true

  try {
    await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 15_000 })
    const origin = resolveE2eBackendOrigin()
    // ApprovalRequest includes optional `includeGasInfo` (Trading API OpenAPI) — production form sends true.
    const body: ApprovalRequest = {
      walletAddress: params.walletAddress,
      token: params.token,
      amount: params.amount,
      chainId: params.chainId ?? 1,
      includeGasInfo: true,
    }
    const res = await fetch(`${origin}/api/trading/v1/check_approval`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const bodyText = await res.text().catch(() => '')
    if (!res.ok) {
      const message = `[warmCheckApprovalOnBackend] check_approval ${res.status}: ${bodyText.slice(0, 300)}`
      if (failClosed) {
        throw new Error(message)
      }
      // eslint-disable-next-line no-console -- E2E diagnostics
      console.warn(message)
      return
    }
    if (params.expectApprovalTx !== undefined) {
      let parsed: { approval?: unknown } = {}
      try {
        parsed = JSON.parse(bodyText) as { approval?: unknown }
      } catch {
        const message = `[warmCheckApprovalOnBackend] invalid JSON: ${bodyText.slice(0, 200)}`
        if (failClosed) {
          throw new Error(message)
        }
        // eslint-disable-next-line no-console -- E2E diagnostics
        console.warn(message)
        return
      }
      const hasApproval = parsed.approval != null
      if (hasApproval !== params.expectApprovalTx) {
        const message =
          `[warmCheckApprovalOnBackend] expected approval ${params.expectApprovalTx ? 'tx' : 'null'}, ` +
          `got ${hasApproval ? 'tx' : 'null'}`
        if (failClosed) {
          throw new Error(message)
        }
        // eslint-disable-next-line no-console -- E2E diagnostics
        console.warn(message)
        return
      }
    }
    await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 30_000 })
  } catch (error) {
    if (failClosed) {
      throw error instanceof Error ? error : new Error(String(error))
    }
    const message = error instanceof Error ? error.message : String(error)
    // eslint-disable-next-line no-console -- E2E diagnostics
    console.warn(`[warmCheckApprovalOnBackend] skip: ${message}`)
  }
}
