import { recordSwapE2eDiagnostic } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import { recordSwapE2eTraceIssue } from 'uniswap/src/features/transactions/swap/services/swapE2eTrace'
import {
  ApprovalAction,
  TokenApprovalInfo,
} from 'uniswap/src/features/transactions/swap/types/trade'
import type { E2eJsonObject } from 'utilities/src/e2e/types'

export type SwapApprovalDiagnosticSnapshot = {
  capturedAt: number
  action: ApprovalAction
  noApprovalRequiredFromApi: boolean
  approvalBatchedWithSwap: boolean
  approvalCheckSettled: boolean
  shouldSkipCheckApproval: boolean
  hasApprovalTxInResponse: boolean
  hasApproveTxInContext: boolean
  reviewCtaText: string | null
  expectedReviewCta: string | null
  mismatch: boolean
  queryError: string | null
  token?: string
  amount?: string
  walletAddress?: string
  chainId?: number
}

/** JSON-serializable approval diagnostic written to E2E trace/diagnostic buffers. */
export type SwapApprovalDiagnosticE2eContext = E2eJsonObject

export function buildSwapApprovalDiagnosticE2eContext(
  snapshot: SwapApprovalDiagnosticSnapshot,
): SwapApprovalDiagnosticE2eContext {
  const context = {
    capturedAt: snapshot.capturedAt,
    action: snapshot.action,
    noApprovalRequiredFromApi: snapshot.noApprovalRequiredFromApi,
    approvalBatchedWithSwap: snapshot.approvalBatchedWithSwap,
    approvalCheckSettled: snapshot.approvalCheckSettled,
    shouldSkipCheckApproval: snapshot.shouldSkipCheckApproval,
    hasApprovalTxInResponse: snapshot.hasApprovalTxInResponse,
    hasApproveTxInContext: snapshot.hasApproveTxInContext,
    reviewCtaText: snapshot.reviewCtaText,
    expectedReviewCta: snapshot.expectedReviewCta,
    mismatch: snapshot.mismatch,
    queryError: snapshot.queryError,
    ...(snapshot.token !== undefined ? { token: snapshot.token } : {}),
    ...(snapshot.amount !== undefined ? { amount: snapshot.amount } : {}),
    ...(snapshot.walletAddress !== undefined ? { walletAddress: snapshot.walletAddress } : {}),
    ...(snapshot.chainId !== undefined ? { chainId: snapshot.chainId } : {}),
  } satisfies E2eJsonObject
  return context
}

export function buildSwapCheckApprovalErrorContext(input: {
  code: string
  message: string
  token?: string
  walletAddress?: string
  chainId?: number
}): E2eJsonObject {
  const context = {
    code: input.code,
    message: input.message,
    ...(input.token !== undefined ? { token: input.token } : {}),
    ...(input.walletAddress !== undefined ? { walletAddress: input.walletAddress } : {}),
    ...(input.chainId !== undefined ? { chainId: input.chainId } : {}),
  } satisfies E2eJsonObject
  return context
}

export function buildSwapAlreadyApprovedE2eContext(input: {
  alreadyApproved: boolean
  action: ApprovalAction
  noApprovalRequiredFromApi: boolean
  approvalBatchedWithSwap: boolean
  approvalCheckSettled: boolean
  hasPermitTransaction: boolean
  quoteRequestId: string
}): E2eJsonObject {
  const context = {
    alreadyApproved: input.alreadyApproved,
    action: input.action,
    noApprovalRequiredFromApi: input.noApprovalRequiredFromApi,
    approvalBatchedWithSwap: input.approvalBatchedWithSwap,
    approvalCheckSettled: input.approvalCheckSettled,
    hasPermitTransaction: input.hasPermitTransaction,
    quoteRequestId: input.quoteRequestId,
  } satisfies E2eJsonObject
  return context
}

declare global {
  interface Window {
    __playwrightReadSwapApprovalDiagnostic__?: () => SwapApprovalDiagnosticSnapshot | null
  }
}

let latestSnapshot: SwapApprovalDiagnosticSnapshot | null = null

export function recordSwapApprovalCtaMismatchIssue(snapshot: SwapApprovalDiagnosticSnapshot): void {
  if (!snapshot.mismatch || typeof window === 'undefined') {
    return
  }
  recordSwapE2eTraceIssue({
    severity: 'error',
    code: 'SWAP_APPROVAL_CTA_MISMATCH',
    message: `Review CTA mismatch: got ${snapshot.reviewCtaText} expected ${snapshot.expectedReviewCta}`,
    context: buildSwapApprovalDiagnosticE2eContext(snapshot),
  })
}

export function publishSwapApprovalDiagnostic(snapshot: SwapApprovalDiagnosticSnapshot): void {
  latestSnapshot = snapshot
  if (typeof window !== 'undefined') {
    window.__playwrightReadSwapApprovalDiagnostic__ = (): SwapApprovalDiagnosticSnapshot | null =>
      latestSnapshot
  }
  recordSwapE2eDiagnostic(
    'swapApprovalDiagnostics',
    buildSwapApprovalDiagnosticE2eContext(snapshot),
  )
  recordSwapApprovalCtaMismatchIssue(snapshot)
}

export function readSwapApprovalDiagnostic(): SwapApprovalDiagnosticSnapshot | null {
  return latestSnapshot
}

/** Interface review CTA when ERC-20 → Permit2 approval is required (Cypress parity). */
export function expectedInterfaceReviewCtaForApproval(
  tokenApprovalInfo: TokenApprovalInfo,
  options?: { hasApproveTxInContext?: boolean; hasPermitTx?: boolean; unsigned?: boolean },
): string | null {
  const needsErc20Approval =
    tokenApprovalInfo.action === ApprovalAction.Permit2Approve ||
    tokenApprovalInfo.action === ApprovalAction.RevokeAndPermit2Approve ||
    Boolean(
      ('txRequest' in tokenApprovalInfo && tokenApprovalInfo.txRequest) ||
        ('cancelTxRequest' in tokenApprovalInfo && tokenApprovalInfo.cancelTxRequest),
    ) ||
    options?.hasApproveTxInContext

  if (needsErc20Approval || options?.hasPermitTx) {
    return 'Approve and swap'
  }
  if (options?.unsigned) {
    return 'Sign and swap'
  }
  if (tokenApprovalInfo.action === ApprovalAction.None) {
    return 'Swap'
  }
  return null
}

export function isReviewCtaMismatch(
  reviewCtaText: string | null,
  expectedReviewCta: string | null,
): boolean {
  if (!reviewCtaText || !expectedReviewCta) {
    return false
  }
  return reviewCtaText.trim().toLowerCase() !== expectedReviewCta.trim().toLowerCase()
}
