import type { E2eJsonObject, E2eTraceSpanRecord } from 'utilities/src/e2e/types'

/** Swap form forensics captured in-browser during Playwright E2E (see `readSwapFormForensicsFromPage`). */
export type SwapE2eFormForensics = {
  capturedAt: number
  path: string
  href: string
  /** Text from `[data-testid=review-swap]` when visible. */
  reviewButtonText: string | null
  /** Text from review-swap test id or first Review/Approve/Sign/Wrap role button. */
  actionableReviewButtonText: string | null
  reviewSwapTestIdVisible: boolean
  reviewRoleMatchVisible: boolean
  /** Whether the review CTA host is enabled (not aria-disabled / not native disabled). */
  reviewButtonEnabled: boolean | null
  /** `[data-testid=swap-review-modal][data-state=open]` visible — review sheet mounted. */
  swapReviewModalShellOpen: boolean
  /** Visible dialog/warning buttons blocking the review flow. */
  visibleWarningModalButtons: string[]
  amountInputIn: string | null
  amountInputOut: string | null
  /** DOM actionability for amount-input-in (Playwright fill requires enabled + editable). */
  amountInputInActionability: SwapE2eAmountInputActionability | null
  walletConnectedVisible: boolean
  /** Text from review modal submit (`data-testid=swap`). */
  reviewSubmitButtonText: string | null
  reviewSubmitButtonEnabled: boolean | null
  swapApprovalDiagnostic: E2eJsonObject | null
  /** Latest wallet_getCapabilities settle snapshot (EIP-5792 / atomic batch gate). */
  walletCapabilitiesDiagnostic: E2eJsonObject | null
  visiblePendingLabels: string[]
  swapDiagnosticsCount: number
  /** Recent `__swapE2eDiagnostics` ring (parity with liquidity forensics). */
  recentSwapDiagnostics: Array<{ ts: number; source: string; detail?: E2eJsonObject }>
  traceIssueCount: number
  recentTraceIssues: Array<{ code: string; message: string; severity?: string }>
  traceSpanCount: number
  recentTraceSpans: Array<Pick<E2eTraceSpanRecord, 'op' | 'name' | 'durationMs' | 'data'>>
}

/** In-browser amount input actionability captured for E2E failure diaries. */
export type SwapE2eAmountInputActionability = {
  tagName: string
  disabledAttr: boolean
  disabledProp: boolean
  readOnlyAttr: boolean
  readOnlyProp: boolean
  ariaDisabled: string | null
  ariaReadOnly: string | null
  dataDisabled: string | null
  tabIndex: string | null
  pointerEvents: string
  inertAncestor: boolean
  disabledAncestor: boolean
  ariaDisabledAncestor: boolean
}

export const SWAP_E2E_PIPELINE_ISSUE_CODES = {
  REVIEW_CTA_UNAVAILABLE: 'SWAP_REVIEW_CTA_UNAVAILABLE',
  APPROVAL_CTA_MISMATCH: 'SWAP_APPROVAL_CTA_MISMATCH',
  CHECK_APPROVAL_FAILED: 'SWAP_CHECK_APPROVAL_FAILED',
  ANVIL_EVM_MINE_FAILED: 'ANVIL_EVM_MINE_FAILED',
  ONCHAIN_FAILED: 'SWAP_ONCHAIN_FAILED',
  PIPELINE_TIMEOUT: 'SWAP_PIPELINE_TIMEOUT',
  /** Amount input failed Playwright enabled+editable checks (Tamagui readOnly/disabled). */
  AMOUNT_INPUT_LOCKED: 'SWAP_AMOUNT_INPUT_LOCKED',
  /** Confirmed ActivityPopup ("Swapped") not observed within DEFAULT_TXN_DISMISS_MS. */
  CONFIRMED_TOAST_MISSING: 'SWAP_CONFIRMED_TOAST_MISSING',
  /** Expected SWAP_TRANSACTION_COMPLETED / TTS props never reached Amplitude harness. */
  TTS_AMPLITUDE_MISSING: 'SWAP_TTS_AMPLITUDE_MISSING',
  /** Success-path marker: Amplitude completed event was sent (E2E diary only). */
  TTS_AMPLITUDE_EMITTED: 'SWAP_TTS_AMPLITUDE_EMITTED',
} as const

/** Backend Amplitude proxy ingest diary code (no harness intercept). */
export const AMPLITUDE_PROXY_E2E_ISSUE_CODE = 'AMPLITUDE_PROXY_INGEST' as const

/** wallet_getCapabilities settle codes (web `walletCapabilitiesDiagnostics` + Slack diary). */
export const WALLET_CAPABILITIES_E2E_ISSUE_CODES = {
  SETTLED_SUPPORTED: 'WALLET_CAPABILITIES_SETTLED_SUPPORTED',
  SETTLED_UNSUPPORTED: 'WALLET_CAPABILITIES_SETTLED_UNSUPPORTED',
  TIMEOUT: 'WALLET_CAPABILITIES_TIMEOUT',
  FETCH_ERROR: 'WALLET_CAPABILITIES_FETCH_ERROR',
} as const

/** E2E context for Amplitude TTS / completed-swap analytics correlation (prefer `hash`). */
export function buildSwapAmplitudeE2eContext(input: {
  eventType: string
  hash?: string
  batchId?: string
  chainId?: number
  timeToSwap?: number
  timeToSwapSinceFirstInput?: number
  routing?: string
  toastSeen?: boolean
  seenEventTypes?: string[]
}): E2eJsonObject {
  return {
    eventType: input.eventType,
    ...(input.hash !== undefined ? { hash: input.hash } : {}),
    ...(input.batchId !== undefined ? { batchId: input.batchId } : {}),
    ...(input.chainId !== undefined ? { chainId: input.chainId } : {}),
    ...(input.timeToSwap !== undefined ? { time_to_swap: input.timeToSwap } : {}),
    ...(input.timeToSwapSinceFirstInput !== undefined
      ? { time_to_swap_since_first_input: input.timeToSwapSinceFirstInput }
      : {}),
    ...(input.routing !== undefined ? { routing: input.routing } : {}),
    ...(input.toastSeen !== undefined ? { toastSeen: input.toastSeen } : {}),
    ...(input.seenEventTypes?.length ? { seenEventTypes: input.seenEventTypes } : {}),
  } satisfies E2eJsonObject
}

/** E2E context when Confirmed ActivityPopup was never observed. */
export function buildSwapConfirmedToastMissingE2eContext(input: {
  hash?: string
  walletRpcMethods?: string[]
  formReady?: boolean
  dismissMs?: number
}): E2eJsonObject {
  return {
    ...(input.hash !== undefined ? { hash: input.hash } : {}),
    ...(input.walletRpcMethods?.length ? { walletRpcMethods: input.walletRpcMethods } : {}),
    ...(input.formReady !== undefined ? { formReady: input.formReady } : {}),
    ...(input.dismissMs !== undefined ? { dismissMs: input.dismissMs } : {}),
  } satisfies E2eJsonObject
}

/** E2E issue context when an on-chain swap transaction fails. */
export function buildSwapOnchainFailedE2eContext(input: {
  hash: string
  chainId: number
  batchId?: string
  routing: string
}): E2eJsonObject {
  return {
    hash: input.hash,
    chainId: input.chainId,
    routing: input.routing,
    ...(input.batchId !== undefined ? { batchId: input.batchId } : {}),
  } satisfies E2eJsonObject
}

/** E2E issue context when a UniswapX order does not fill. */
export function buildUniswapXOrderNotFilledE2eContext(input: {
  orderHash: string
  chainId: number
  signatureType: string
  status: string
  hash?: string
}): E2eJsonObject {
  return {
    orderHash: input.orderHash,
    chainId: input.chainId,
    signatureType: input.signatureType,
    status: input.status,
    ...(input.hash !== undefined ? { hash: input.hash } : {}),
  } satisfies E2eJsonObject
}

/** JSON-serializable forensics payload for E2E trace issues. */
export function buildSwapFormForensicsE2eContext(forensics: SwapE2eFormForensics): E2eJsonObject {
  const context = {
    path: forensics.path,
    href: forensics.href,
    reviewButtonText: forensics.reviewButtonText,
    actionableReviewButtonText: forensics.actionableReviewButtonText,
    reviewSwapTestIdVisible: forensics.reviewSwapTestIdVisible,
    reviewRoleMatchVisible: forensics.reviewRoleMatchVisible,
    reviewButtonEnabled: forensics.reviewButtonEnabled,
    swapReviewModalShellOpen: forensics.swapReviewModalShellOpen,
    visibleWarningModalButtons: forensics.visibleWarningModalButtons,
    amountInputIn: forensics.amountInputIn,
    amountInputOut: forensics.amountInputOut,
    ...(forensics.amountInputInActionability
      ? { amountInputInActionability: forensics.amountInputInActionability }
      : {}),
    walletConnectedVisible: forensics.walletConnectedVisible,
    reviewSubmitButtonText: forensics.reviewSubmitButtonText,
    reviewSubmitButtonEnabled: forensics.reviewSubmitButtonEnabled,
    visiblePendingLabels: forensics.visiblePendingLabels,
    swapDiagnosticsCount: forensics.swapDiagnosticsCount,
    traceIssueCount: forensics.traceIssueCount,
    traceSpanCount: forensics.traceSpanCount,
    ...(forensics.swapApprovalDiagnostic
      ? { swapApprovalDiagnostic: forensics.swapApprovalDiagnostic }
      : {}),
    ...(forensics.walletCapabilitiesDiagnostic
      ? { walletCapabilitiesDiagnostic: forensics.walletCapabilitiesDiagnostic }
      : {}),
    ...(forensics.recentSwapDiagnostics.length
      ? { recentSwapDiagnostics: forensics.recentSwapDiagnostics }
      : {}),
    ...(forensics.recentTraceIssues.length
      ? { recentTraceIssues: forensics.recentTraceIssues }
      : {}),
    ...(forensics.recentTraceSpans.length ? { recentTraceSpans: forensics.recentTraceSpans } : {}),
  } satisfies E2eJsonObject
  return context
}

export function formatSwapFormForensicsForError(forensics: SwapE2eFormForensics): string {
  return [
    `path=${forensics.path}`,
    `reviewTestId=${forensics.reviewSwapTestIdVisible} roleMatch=${
      forensics.reviewRoleMatchVisible
    } enabled=${forensics.reviewButtonEnabled} text=${JSON.stringify(
      forensics.actionableReviewButtonText ?? forensics.reviewButtonText,
    )}`,
    `reviewModalShell=${forensics.swapReviewModalShellOpen} warningButtons=${
      forensics.visibleWarningModalButtons.length
        ? forensics.visibleWarningModalButtons.join('|')
        : '(none)'
    }`,
    `amountIn=${JSON.stringify(forensics.amountInputIn)} amountOut=${JSON.stringify(
      forensics.amountInputOut,
    )}`,
    forensics.amountInputInActionability
      ? `amountInActionability=${JSON.stringify(forensics.amountInputInActionability)}`
      : undefined,
    `walletConnected=${forensics.walletConnectedVisible}`,
    `pendingUi=${
      forensics.visiblePendingLabels.length ? forensics.visiblePendingLabels.join('|') : '(none)'
    }`,
    forensics.reviewSubmitButtonText != null
      ? `reviewSubmit=${JSON.stringify(forensics.reviewSubmitButtonText)} enabled=${
          forensics.reviewSubmitButtonEnabled
        }`
      : undefined,
    forensics.swapApprovalDiagnostic
      ? `approvalDiag=${JSON.stringify(forensics.swapApprovalDiagnostic)}`
      : undefined,
    forensics.walletCapabilitiesDiagnostic
      ? `capabilitiesDiag=${JSON.stringify(forensics.walletCapabilitiesDiagnostic)}`
      : undefined,
    `swapDiagnostics=${forensics.swapDiagnosticsCount} traceIssues=${forensics.traceIssueCount}`,
    forensics.recentSwapDiagnostics.length
      ? `swapDiag=${forensics.recentSwapDiagnostics
          .map((d) => `${d.source}`)
          .join(' | ')}`
      : undefined,
    forensics.recentTraceIssues.length
      ? `traceIssues=${forensics.recentTraceIssues
          .map((i) => `${i.code}:${i.message}`)
          .join(' | ')}`
      : undefined,
    forensics.recentTraceSpans.length
      ? `traceSpans=${forensics.recentTraceSpans
          .map((s) => `${s.op}(${s.durationMs.toFixed(0)}ms):${JSON.stringify(s.data ?? {})}`)
          .join(' | ')}`
      : undefined,
  ]
    .filter(Boolean)
    .join('\n')
}
